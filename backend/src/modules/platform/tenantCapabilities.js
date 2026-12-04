import { query, withTransaction } from '../../shared/db.js';
import { AppError, BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';

const CACHE_TTL_MS = 30_000;
const capabilityCache = new Map();

export function invalidateTenantCapabilities(dealershipId) {
  if (!dealershipId) {
    capabilityCache.clear();
    return;
  }
  capabilityCache.delete(String(dealershipId));
}

/**
 * Computes subscription grace window and effective operational access mode.
 * Keeps business `status` separate from `subscription_status`.
 */
export function computeSubscriptionState(row) {
  const subscriptionStatus = row.subscription_status || 'active';
  const gracePeriodDays = Number.isFinite(Number(row.grace_period_days))
    ? Number(row.grace_period_days)
    : 7;
  const restrictedAccessPolicy = row.restricted_access_policy || 'warn_only';
  const pastDueSince = row.past_due_since ? new Date(row.past_due_since) : null;
  const graceExtendedUntil = row.grace_extended_until ? new Date(row.grace_extended_until) : null;

  let computedGraceEnd = null;
  if (pastDueSince) {
    computedGraceEnd = new Date(pastDueSince.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000);
  }
  let graceExpiresAt = computedGraceEnd;
  if (graceExtendedUntil && (!graceExpiresAt || graceExtendedUntil > graceExpiresAt)) {
    graceExpiresAt = graceExtendedUntil;
  }

  const now = new Date();
  const isPastDue = subscriptionStatus === 'past_due';
  const isInGracePeriod = isPastDue && (!graceExpiresAt || now <= graceExpiresAt);
  const isGraceExpired = isPastDue && Boolean(graceExpiresAt && now > graceExpiresAt);

  let daysRemainingInGrace = 0;
  if (isPastDue && graceExpiresAt && now <= graceExpiresAt) {
    daysRemainingInGrace = Math.max(0, Math.ceil((graceExpiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
  } else if (isPastDue && !graceExpiresAt) {
    daysRemainingInGrace = gracePeriodDays;
  }

  let effectiveAccessMode = 'full';
  let warningMessage = null;

  if (subscriptionStatus === 'trial') {
    const trialEndsAt = row.trial_ends_at ? new Date(row.trial_ends_at) : null;
    if (trialEndsAt && now > trialEndsAt) {
      effectiveAccessMode = restrictedAccessPolicy === 'read_only' ? 'read_only'
        : restrictedAccessPolicy === 'suspended' ? 'blocked'
        : 'warn';
      warningMessage = 'Your trial period has ended. Please activate a subscription plan.';
    } else if (trialEndsAt) {
      const trialDays = Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
      if (trialDays <= 7) {
        effectiveAccessMode = 'warn';
        warningMessage = `Trial ends in ${trialDays} day(s).`;
      }
    }
  } else if (isPastDue) {
    if (isInGracePeriod) {
      effectiveAccessMode = 'warn';
      warningMessage = `Subscription payment is past due. Full operational access continues during your ${gracePeriodDays}-day grace period (${daysRemainingInGrace} day(s) remaining).`;
    } else {
      if (restrictedAccessPolicy === 'read_only') {
        effectiveAccessMode = 'read_only';
        warningMessage = 'Subscription grace period has expired. Workspace is temporarily in read-only mode until payment is resolved.';
      } else if (restrictedAccessPolicy === 'suspended') {
        effectiveAccessMode = 'blocked';
        warningMessage = 'Subscription grace period has expired and workspace access is restricted.';
      } else {
        effectiveAccessMode = 'warn';
        warningMessage = 'Subscription payment is past due and the grace period has expired. Please settle your subscription invoice.';
      }
    }
  } else if (subscriptionStatus === 'cancelled' || subscriptionStatus === 'expired') {
    if (restrictedAccessPolicy === 'read_only') {
      effectiveAccessMode = 'read_only';
    } else if (restrictedAccessPolicy === 'suspended') {
      effectiveAccessMode = 'blocked';
    } else {
      effectiveAccessMode = 'warn';
    }
    warningMessage = `Subscription status is ${subscriptionStatus}. Please contact platform support to renew.`;
  }

  return {
    subscriptionStatus,
    isPastDue,
    gracePeriodDays,
    pastDueSince: pastDueSince ? pastDueSince.toISOString() : null,
    graceExtendedUntil: graceExtendedUntil ? graceExtendedUntil.toISOString() : null,
    graceExpiresAt: graceExpiresAt ? graceExpiresAt.toISOString() : null,
    isInGracePeriod,
    isGraceExpired,
    daysRemainingInGrace,
    restrictedAccessPolicy,
    effectiveAccessMode,
    warningMessage,
    trialEndsAt: row.trial_ends_at ? new Date(row.trial_ends_at).toISOString() : null,
    subscriptionEndsAt: row.subscription_ends_at ? new Date(row.subscription_ends_at).toISOString() : null,
  };
}

/**
 * Returns the full canonical registry of modules, features, dependency edges, and pages.
 */
export async function getCanonicalRegistry() {
  const [modRes, featRes, depRes, pageRes, edModRes, edFeatRes] = await Promise.all([
    query(`SELECT id, key, name, description, category, depends_on, backend_resources, sort_order, is_core, is_implemented FROM platform_modules WHERE is_active = TRUE ORDER BY sort_order ASC, name ASC`),
    query(`SELECT pf.*, pm.key AS module_key, pm.name AS module_name FROM platform_features pf JOIN platform_modules pm ON pm.id = pf.module_id WHERE pf.is_active = TRUE ORDER BY pf.sort_order ASC, pf.name ASC`),
    query(`
      SELECT fd.id, f.key AS feature_key, f.name AS feature_name,
             df.key AS depends_on_feature_key, df.name AS depends_on_feature_name,
             dm.key AS depends_on_module_key, dm.name AS depends_on_module_name
      FROM feature_dependencies fd
      JOIN platform_features f ON f.id = fd.feature_id
      LEFT JOIN platform_features df ON df.id = fd.depends_on_feature_id
      LEFT JOIN platform_modules dm ON dm.id = fd.depends_on_module_id
    `),
    query(`
      SELECT pp.*, pm.key AS module_key, pf.key AS feature_key
      FROM platform_pages pp
      JOIN platform_modules pm ON pm.id = pp.module_id
      LEFT JOIN platform_features pf ON pf.id = pp.feature_id
      ORDER BY pp.default_order ASC, pp.default_label ASC
    `),
    query(`
      SELECT em.edition_id, pe.key AS edition_key, pm.key AS module_key, em.availability, em.default_enabled
      FROM edition_modules em
      JOIN product_editions pe ON pe.id = em.edition_id
      JOIN platform_modules pm ON pm.id = em.module_id
    `),
    query(`
      SELECT ef.edition_id, pe.key AS edition_key, pf.key AS feature_key, ef.availability, ef.default_enabled
      FROM edition_features ef
      JOIN product_editions pe ON pe.id = ef.edition_id
      JOIN platform_features pf ON pf.id = ef.feature_id
    `),
  ]);

  return {
    modules: modRes.rows,
    features: featRes.rows,
    featureDependencies: depRes.rows,
    pages: pageRes.rows,
    editionModules: edModRes.rows,
    editionFeatures: edFeatRes.rows,
  };
}

/**
 * Resolves effective tenant lifecycle state, edition, modules, features, and sidebar navigation.
 */
export async function resolveTenantCapabilities(dealershipId, { useCache = true } = {}) {
  const key = String(dealershipId);
  if (useCache) {
    const cached = capabilityCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const { rows: dlRows } = await query(
    `SELECT d.id, d.name, d.code, d.is_active, d.status, d.edition_id,
            d.subscription_status, d.grace_period_days, d.past_due_since,
            d.grace_extended_until, d.restricted_access_policy,
            d.user_limit_override, d.trial_ends_at, d.subscription_ends_at,
            d.suspended_at, d.suspension_reason, d.archived_at,
            pe.key AS edition_key, pe.name AS edition_name, pe.default_user_limit
     FROM dealerships d
     LEFT JOIN product_editions pe ON pe.id = d.edition_id
     WHERE d.id = $1`,
    [dealershipId]
  );

  if (dlRows.length === 0) {
    return null;
  }

  const dl = dlRows[0];

  const [modRes, featRes, depRes, pageRes] = await Promise.all([
    query(
      `SELECT m.id, m.key, m.name, m.description, m.category, m.depends_on,
              m.backend_resources, m.sort_order, m.is_core, m.is_implemented,
              em.availability, em.default_enabled,
              tmo.is_enabled AS override_enabled,
              tmo.explicit_grant,
              tmo.reason AS override_reason
       FROM platform_modules m
       LEFT JOIN edition_modules em
         ON em.module_id = m.id AND em.edition_id = $2
       LEFT JOIN tenant_module_overrides tmo
         ON tmo.module_id = m.id AND tmo.dealership_id = $1
       WHERE m.is_active = TRUE
       ORDER BY m.sort_order ASC, m.name ASC`,
      [dealershipId, dl.edition_id]
    ),
    query(
      `SELECT pf.id, pf.module_id, pm.key AS module_key, pf.key, pf.name, pf.description,
              pf.is_optional, pf.default_enabled AS feature_baseline, pf.backend_resource, pf.sort_order,
              ef.availability, ef.default_enabled AS edition_default_enabled,
              tfo.is_enabled AS override_enabled,
              tfo.explicit_grant,
              tfo.reason AS override_reason
       FROM platform_features pf
       JOIN platform_modules pm ON pm.id = pf.module_id
       LEFT JOIN edition_features ef
         ON ef.feature_id = pf.id AND ef.edition_id = $2
       LEFT JOIN tenant_feature_overrides tfo
         ON tfo.feature_id = pf.id AND tfo.dealership_id = $1
       WHERE pf.is_active = TRUE AND pm.is_active = TRUE
       ORDER BY pf.sort_order ASC, pf.name ASC`,
      [dealershipId, dl.edition_id]
    ),
    query(
      `SELECT fd.feature_id, f.key AS feature_key,
              df.key AS depends_on_feature_key, df.name AS depends_on_feature_name,
              dm.key AS depends_on_module_key, dm.name AS depends_on_module_name
       FROM feature_dependencies fd
       JOIN platform_features f ON f.id = fd.feature_id
       LEFT JOIN platform_features df ON df.id = fd.depends_on_feature_id
       LEFT JOIN platform_modules dm ON dm.id = fd.depends_on_module_id`
    ),
    query(
      `SELECT pp.id, pp.key, pp.route_path, pp.default_label, pp.default_group, pp.icon_name,
              pp.default_order, pp.required_resource, pp.required_action, pp.is_default_visible,
              pm.key AS module_key, pf.key AS feature_key,
              epc.custom_label AS ed_label, epc.custom_group AS ed_group, epc.sort_order AS ed_order, epc.is_visible AS ed_visible,
              tpc.custom_label AS tn_label, tpc.custom_group AS tn_group, tpc.sort_order AS tn_order, tpc.is_visible AS tn_visible
       FROM platform_pages pp
       JOIN platform_modules pm ON pm.id = pp.module_id
       LEFT JOIN platform_features pf ON pf.id = pp.feature_id
       LEFT JOIN page_configurations epc ON epc.page_id = pp.id AND epc.scope_type = 'edition' AND epc.edition_id = $2
       LEFT JOIN page_configurations tpc ON tpc.page_id = pp.id AND tpc.scope_type = 'tenant' AND tpc.dealership_id = $1
       ORDER BY COALESCE(tpc.sort_order, epc.sort_order, pp.default_order) ASC, pp.default_label ASC`,
      [dealershipId, dl.edition_id]
    ),
  ]);

  const modules = {};
  const moduleDetails = modRes.rows.map((m) => {
    const availability = m.availability || 'unavailable';
    const defaultEnabled = Boolean(m.default_enabled);
    const hasOverride = m.override_enabled !== null && m.override_enabled !== undefined;
    const explicitGrant = Boolean(m.explicit_grant);

    let effectiveEnabled = false;
    if (m.is_core) {
      effectiveEnabled = true;
    } else if (hasOverride) {
      if (availability === 'unavailable' && !explicitGrant) {
        effectiveEnabled = false;
      } else {
        effectiveEnabled = Boolean(m.override_enabled);
      }
    } else {
      effectiveEnabled = defaultEnabled;
    }

    modules[m.key] = effectiveEnabled;

    return {
      id: m.id,
      key: m.key,
      name: m.name,
      description: m.description,
      category: m.category,
      dependsOn: m.depends_on || [],
      backendResources: m.backend_resources || [],
      sortOrder: m.sort_order,
      isCore: Boolean(m.is_core),
      isImplemented: Boolean(m.is_implemented),
      availability,
      defaultEnabled,
      overrideEnabled: hasOverride ? Boolean(m.override_enabled) : null,
      explicitGrant,
      overrideReason: m.override_reason || null,
      effectiveEnabled,
    };
  });

  // Group feature dependencies
  const featDepsMap = new Map();
  for (const d of depRes.rows) {
    if (!featDepsMap.has(d.feature_key)) {
      featDepsMap.set(d.feature_key, { modules: [], features: [] });
    }
    const bucket = featDepsMap.get(d.feature_key);
    if (d.depends_on_module_key) bucket.modules.push(d.depends_on_module_key);
    if (d.depends_on_feature_key) bucket.features.push(d.depends_on_feature_key);
  }

  // First pass: resolve raw feature enablement based on module + edition + override
  const rawFeatures = {};
  const featureDrafts = featRes.rows.map((f) => {
    const availability = f.availability || 'unavailable';
    const defaultEnabled = Boolean(f.edition_default_enabled);
    const hasOverride = f.override_enabled !== null && f.override_enabled !== undefined;
    const explicitGrant = Boolean(f.explicit_grant);

    let candidateEnabled = false;
    if (modules[f.module_key] !== true) {
      candidateEnabled = false;
    } else if (hasOverride) {
      if (availability === 'unavailable' && !explicitGrant) {
        candidateEnabled = false;
      } else {
        candidateEnabled = Boolean(f.override_enabled);
      }
    } else {
      candidateEnabled = defaultEnabled;
    }

    rawFeatures[f.key] = candidateEnabled;
    return {
      ...f,
      availability,
      defaultEnabled,
      hasOverride,
      explicitGrant,
      candidateEnabled,
    };
  });

  // Second pass: enforce feature dependency constraints cleanly (fixed-point pass)
  const features = { ...rawFeatures };
  let changed = true;
  let guard = 0;
  while (changed && guard < 10) {
    changed = false;
    guard += 1;
    for (const f of featureDrafts) {
      if (!features[f.key]) continue;
      const deps = featDepsMap.get(f.key);
      if (!deps) continue;
      const modMissing = deps.modules.some((mk) => modules[mk] !== true);
      const featMissing = deps.features.some((fk) => features[fk] !== true);
      if (modMissing || featMissing) {
        features[f.key] = false;
        changed = true;
      }
    }
  }

  const featureDetails = featureDrafts.map((f) => {
    const deps = featDepsMap.get(f.key) || { modules: [], features: [] };
    return {
      id: f.id,
      moduleId: f.module_id,
      moduleKey: f.module_key,
      key: f.key,
      name: f.name,
      description: f.description,
      isOptional: Boolean(f.is_optional),
      backendResource: f.backend_resource,
      sortOrder: f.sort_order,
      availability: f.availability,
      defaultEnabled: f.defaultEnabled,
      overrideEnabled: f.hasOverride ? Boolean(f.override_enabled) : null,
      explicitGrant: f.explicitGrant,
      overrideReason: f.override_reason || null,
      dependsOnModules: deps.modules,
      dependsOnFeatures: deps.features,
      effectiveEnabled: Boolean(features[f.key]),
    };
  });

  // Resolve sidebar navigation pages
  const pageConfigs = pageRes.rows.map((p) => {
    const label = p.tn_label || p.ed_label || p.default_label;
    const group = p.tn_group !== null && p.tn_group !== undefined
      ? p.tn_group
      : (p.ed_group !== null && p.ed_group !== undefined ? p.ed_group : p.default_group);
    const order = p.tn_order ?? p.ed_order ?? p.default_order;
    const configuredVisible = p.tn_visible !== null && p.tn_visible !== undefined
      ? Boolean(p.tn_visible)
      : (p.ed_visible !== null && p.ed_visible !== undefined ? Boolean(p.ed_visible) : Boolean(p.is_default_visible));
    const moduleActive = modules[p.module_key] === true;
    const featureActive = !p.feature_key || features[p.feature_key] === true;

    return {
      id: p.id,
      key: p.key,
      moduleKey: p.module_key,
      featureKey: p.feature_key || null,
      routePath: p.route_path,
      label,
      defaultLabel: p.default_label,
      group,
      defaultGroup: p.default_group,
      iconName: p.icon_name,
      order,
      defaultOrder: p.default_order,
      requiredResource: p.required_resource,
      requiredAction: p.required_action,
      configuredVisible,
      effectiveVisible: Boolean(configuredVisible && moduleActive && featureActive),
      hasTenantOverride: p.tn_label !== null || p.tn_group !== null || p.tn_order !== null || p.tn_visible !== null,
    };
  });

  const navigation = pageConfigs
    .filter((p) => p.effectiveVisible)
    .sort((a, b) => a.order - b.order);

  const subscription = computeSubscriptionState(dl);
  const tenantStatus = dl.status || (dl.is_active ? 'active' : 'suspended');

  const resolved = {
    tenant: {
      id: dl.id,
      name: dl.name,
      code: dl.code,
      status: tenantStatus,
      isActive: tenantStatus === 'active' && Boolean(dl.is_active),
      suspendedAt: dl.suspended_at ? new Date(dl.suspended_at).toISOString() : null,
      suspensionReason: dl.suspension_reason || null,
      archivedAt: dl.archived_at ? new Date(dl.archived_at).toISOString() : null,
      userLimit: dl.user_limit_override ?? dl.default_user_limit ?? null,
      edition: dl.edition_id
        ? { id: dl.edition_id, key: dl.edition_key, name: dl.edition_name }
        : { id: null, key: 'workshop', name: 'AutoCare Workshop' },
      subscription,
    },
    modules,
    features,
    moduleDetails,
    featureDetails,
    pageConfigs,
    navigation,
  };

  if (useCache) {
    capabilityCache.set(key, { value: resolved, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  return resolved;
}

/**
 * Validates and persists module & feature overrides for a tenant with full dependency checks.
 */
export async function applyTenantCapabilityUpdates(
  dealershipId,
  {
    moduleOverrides = [],
    featureOverrides = [],
    enableWithDependencies = false,
    cascadeDisable = false,
    actorId = null,
    ipAddress = null,
  }
) {
  const current = await resolveTenantCapabilities(dealershipId, { useCache: false });
  if (!current) {
    throw new NotFoundError('Business / Tenant');
  }

  const modMap = new Map(current.moduleDetails.map((m) => [m.key, m]));
  const featMap = new Map(current.featureDetails.map((f) => [f.key, f]));

  const desiredModules = { ...current.modules };
  const desiredFeatures = { ...current.features };
  const explicitModGrants = new Map(current.moduleDetails.map((m) => [m.key, m.explicitGrant]));
  const explicitFeatGrants = new Map(current.featureDetails.map((f) => [f.key, f.explicitGrant]));
  const modReasons = new Map();
  const featReasons = new Map();

  for (const ov of moduleOverrides) {
    const mod = modMap.get(ov.moduleKey);
    if (!mod) throw new ValidationError(`Unknown module '${ov.moduleKey}'.`);
    if (mod.isCore && !ov.isEnabled) {
      throw new BusinessRuleError(`Core module '${mod.name}' cannot be disabled.`);
    }
    if (mod.availability === 'unavailable' && ov.isEnabled && !ov.explicitGrant) {
      throw new BusinessRuleError(
        `Module '${mod.name}' is unavailable in ${current.tenant.edition.name} without an explicit Super Admin grant.`
      );
    }
    desiredModules[ov.moduleKey] = ov.isEnabled;
    if (ov.explicitGrant) explicitModGrants.set(ov.moduleKey, true);
    if (ov.reason) modReasons.set(ov.moduleKey, ov.reason);

    // If disabling a module, its features automatically become disabled
    if (!ov.isEnabled) {
      for (const f of current.featureDetails) {
        if (f.moduleKey === ov.moduleKey) {
          desiredFeatures[f.key] = false;
        }
      }
    }
  }

  for (const ov of featureOverrides) {
    const feat = featMap.get(ov.featureKey);
    if (!feat) throw new ValidationError(`Unknown feature '${ov.featureKey}'.`);
    if (feat.availability === 'unavailable' && ov.isEnabled && !ov.explicitGrant) {
      throw new BusinessRuleError(
        `Feature '${feat.name}' is unavailable in ${current.tenant.edition.name} without an explicit Super Admin grant.`
      );
    }
    desiredFeatures[ov.featureKey] = ov.isEnabled;
    if (ov.explicitGrant) explicitFeatGrants.set(ov.featureKey, true);
    if (ov.reason) featReasons.set(ov.featureKey, ov.reason);
  }

  // Dependency validation & optional auto-resolution
  const missingDependencies = [];
  const dependentConflicts = [];

  // 1. Check upward dependencies for enabled modules & features
  const visitedUp = new Set();
  function ensureModuleDeps(modKey) {
    const mod = modMap.get(modKey);
    if (!mod || visitedUp.has(`m:${modKey}`)) return;
    visitedUp.add(`m:${modKey}`);
    for (const depKey of mod.dependsOn || []) {
      if (!desiredModules[depKey]) {
        const depMod = modMap.get(depKey);
        if (enableWithDependencies && depMod) {
          if (depMod.availability === 'unavailable' && !explicitModGrants.get(depKey)) {
            explicitModGrants.set(depKey, true);
          }
          desiredModules[depKey] = true;
          modReasons.set(depKey, `Auto-enabled as dependency of ${mod.name}`);
          ensureModuleDeps(depKey);
        } else {
          missingDependencies.push({
            targetType: 'module',
            targetKey: modKey,
            targetName: mod.name,
            requiresType: 'module',
            requiresKey: depKey,
            requiresName: depMod?.name || depKey,
          });
        }
      }
    }
  }

  function ensureFeatureDeps(featKey) {
    const feat = featMap.get(featKey);
    if (!feat || visitedUp.has(`f:${featKey}`)) return;
    visitedUp.add(`f:${featKey}`);

    // Parent module must be enabled
    if (!desiredModules[feat.moduleKey]) {
      const parentMod = modMap.get(feat.moduleKey);
      if (enableWithDependencies && parentMod) {
        if (parentMod.availability === 'unavailable' && !explicitModGrants.get(feat.moduleKey)) {
          explicitModGrants.set(feat.moduleKey, true);
        }
        desiredModules[feat.moduleKey] = true;
        modReasons.set(feat.moduleKey, `Auto-enabled for feature ${feat.name}`);
        ensureModuleDeps(feat.moduleKey);
      } else {
        missingDependencies.push({
          targetType: 'feature',
          targetKey: featKey,
          targetName: feat.name,
          requiresType: 'module',
          requiresKey: feat.moduleKey,
          requiresName: parentMod?.name || feat.moduleKey,
        });
      }
    }

    for (const depModKey of feat.dependsOnModules || []) {
      if (!desiredModules[depModKey]) {
        const depMod = modMap.get(depModKey);
        if (enableWithDependencies && depMod) {
          if (depMod.availability === 'unavailable' && !explicitModGrants.get(depModKey)) {
            explicitModGrants.set(depModKey, true);
          }
          desiredModules[depModKey] = true;
          modReasons.set(depModKey, `Auto-enabled as dependency of ${feat.name}`);
          ensureModuleDeps(depModKey);
        } else {
          missingDependencies.push({
            targetType: 'feature',
            targetKey: featKey,
            targetName: feat.name,
            requiresType: 'module',
            requiresKey: depModKey,
            requiresName: depMod?.name || depModKey,
          });
        }
      }
    }

    for (const depFeatKey of feat.dependsOnFeatures || []) {
      if (!desiredFeatures[depFeatKey]) {
        const depFeat = featMap.get(depFeatKey);
        if (enableWithDependencies && depFeat) {
          if (depFeat.availability === 'unavailable' && !explicitFeatGrants.get(depFeatKey)) {
            explicitFeatGrants.set(depFeatKey, true);
          }
          desiredFeatures[depFeatKey] = true;
          featReasons.set(depFeatKey, `Auto-enabled as dependency of ${feat.name}`);
          ensureFeatureDeps(depFeatKey);
        } else {
          missingDependencies.push({
            targetType: 'feature',
            targetKey: featKey,
            targetName: feat.name,
            requiresType: 'feature',
            requiresKey: depFeatKey,
            requiresName: depFeat?.name || depFeatKey,
          });
        }
      }
    }
  }

  for (const ov of moduleOverrides) {
    if (ov.isEnabled) ensureModuleDeps(ov.moduleKey);
  }
  for (const ov of featureOverrides) {
    if (ov.isEnabled) ensureFeatureDeps(ov.featureKey);
  }

  // 2. Check downward dependents if modules or features were turned OFF
  if (!enableWithDependencies) {
    let cascadeChanged = true;
    while (cascadeChanged) {
      cascadeChanged = false;
      for (const m of current.moduleDetails) {
        if (!desiredModules[m.key]) continue;
        for (const depKey of m.dependsOn || []) {
          if (!desiredModules[depKey]) {
            if (cascadeDisable && !m.isCore) {
              desiredModules[m.key] = false;
              modReasons.set(m.key, `Cascade-disabled because dependency '${depKey}' was disabled`);
              cascadeChanged = true;
            } else {
              dependentConflicts.push({
                disabledKey: depKey,
                dependentType: 'module',
                dependentKey: m.key,
                dependentName: m.name,
              });
            }
          }
        }
      }

      for (const f of current.featureDetails) {
        if (!desiredFeatures[f.key]) continue;
        const brokenMod = (f.dependsOnModules || []).find((mk) => !desiredModules[mk]);
        const brokenFeat = (f.dependsOnFeatures || []).find((fk) => !desiredFeatures[fk]);
        if (brokenMod || brokenFeat) {
          if (cascadeDisable) {
            desiredFeatures[f.key] = false;
            featReasons.set(f.key, `Cascade-disabled because dependency was disabled`);
            cascadeChanged = true;
          } else {
            dependentConflicts.push({
              disabledKey: brokenMod || brokenFeat,
              dependentType: 'feature',
              dependentKey: f.key,
              dependentName: f.name,
            });
          }
        }
      }
    }
  }

  if (missingDependencies.length > 0) {
    const summary = missingDependencies
      .map((d) => `'${d.targetName}' requires '${d.requiresName}'`)
      .join('; ');
    throw new AppError(
      'DEPENDENCY_CONFLICT',
      `Cannot enable selection because required dependencies are disabled: ${summary}.`,
      422,
      { missingDependencies }
    );
  }

  if (dependentConflicts.length > 0) {
    const summary = dependentConflicts
      .map((d) => `'${d.dependentName}' depends on '${d.disabledKey}'`)
      .join('; ');
    throw new AppError(
      'DEPENDENCY_CONFLICT',
      `Cannot disable selection because active capabilities depend on it: ${summary}.`,
      422,
      { dependentConflicts }
    );
  }

  // Persist diff inside transaction
  await withTransaction(async (client) => {
    for (const m of current.moduleDetails) {
      if (m.isCore) continue;
      const nextEn = Boolean(desiredModules[m.key]);
      const grant = Boolean(explicitModGrants.get(m.key));
      if (nextEn === m.effectiveEnabled && grant === m.explicitGrant) continue;

      if (!grant && nextEn === m.defaultEnabled) {
        await client.query(
          `DELETE FROM tenant_module_overrides WHERE dealership_id = $1 AND module_id = $2`,
          [dealershipId, m.id]
        );
      } else {
        await client.query(
          `INSERT INTO tenant_module_overrides (dealership_id, module_id, is_enabled, explicit_grant, reason, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (dealership_id, module_id)
           DO UPDATE SET
             is_enabled = EXCLUDED.is_enabled,
             explicit_grant = EXCLUDED.explicit_grant,
             reason = EXCLUDED.reason,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [dealershipId, m.id, nextEn, grant, modReasons.get(m.key) || 'Configured by Platform Super Admin', actorId]
        );
      }
    }

    for (const f of current.featureDetails) {
      const nextEn = Boolean(desiredFeatures[f.key]);
      const grant = Boolean(explicitFeatGrants.get(f.key));
      if (nextEn === f.effectiveEnabled && grant === f.explicitGrant) continue;

      if (!grant && nextEn === f.defaultEnabled) {
        await client.query(
          `DELETE FROM tenant_feature_overrides WHERE dealership_id = $1 AND feature_id = $2`,
          [dealershipId, f.id]
        );
      } else {
        await client.query(
          `INSERT INTO tenant_feature_overrides (dealership_id, feature_id, is_enabled, explicit_grant, reason, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (dealership_id, feature_id)
           DO UPDATE SET
             is_enabled = EXCLUDED.is_enabled,
             explicit_grant = EXCLUDED.explicit_grant,
             reason = EXCLUDED.reason,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [dealershipId, f.id, nextEn, grant, featReasons.get(f.key) || 'Configured by Platform Super Admin', actorId]
        );
      }
    }

    await logAudit({
      workshopId: null,
      dealershipId,
      departmentCode: 'DEP-PLT',
      actorId,
      action: 'PLATFORM_TENANT_CAPABILITIES_UPDATED',
      entityType: 'dealership',
      entityId: dealershipId,
      beforeState: { modules: current.modules, features: current.features },
      afterState: { modules: desiredModules, features: desiredFeatures },
      metadata: { enableWithDependencies, cascadeDisable, preservesUserPermissions: true },
      ipAddress,
      client,
    });
  });

  invalidateTenantCapabilities(dealershipId);
  return resolveTenantCapabilities(dealershipId, { useCache: false });
}

/**
 * Dry-run preview of switching a tenant to another product edition.
 */
export async function previewEditionChange(dealershipId, nextEditionKey) {
  const current = await resolveTenantCapabilities(dealershipId, { useCache: false });
  if (!current) throw new NotFoundError('Business / Tenant');

  const { rows: edRows } = await query(
    `SELECT id, key, name, description FROM product_editions WHERE key = $1 AND is_active = TRUE`,
    [nextEditionKey]
  );
  if (edRows.length === 0) throw new NotFoundError(`Product edition '${nextEditionKey}'`);
  const nextEdition = edRows[0];

  const { rows: nextEdMods } = await query(
    `SELECT pm.key, pm.name, em.availability, em.default_enabled
     FROM platform_modules pm
     LEFT JOIN edition_modules em ON em.module_id = pm.id AND em.edition_id = $1
     WHERE pm.is_active = TRUE`,
    [nextEdition.id]
  );

  const modulesGained = [];
  const modulesLost = [];
  const overridesPruned = [];

  for (const nm of nextEdMods) {
    const cur = current.moduleDetails.find((m) => m.key === nm.key);
    if (!cur) continue;
    const nextAvail = nm.availability || 'unavailable';
    const nextDefault = Boolean(nm.default_enabled);

    let nextEffective = cur.isCore ? true : nextDefault;
    if (cur.overrideEnabled !== null) {
      if (nextAvail === 'unavailable' && !cur.explicitGrant) {
        overridesPruned.push({ key: nm.key, name: nm.name });
        nextEffective = false;
      } else {
        nextEffective = cur.overrideEnabled;
      }
    }

    if (!cur.effectiveEnabled && nextEffective) {
      modulesGained.push({ key: nm.key, name: nm.name });
    } else if (cur.effectiveEnabled && !nextEffective) {
      modulesLost.push({ key: nm.key, name: nm.name });
    }
  }

  return {
    currentEdition: current.tenant.edition,
    nextEdition,
    modulesGained,
    modulesLost,
    overridesPruned,
    preservesUserPermissions: true,
  };
}
