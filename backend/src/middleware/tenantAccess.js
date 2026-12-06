import { ForbiddenError } from '../shared/errors.js';
import { resolveTenantCapabilities } from '../modules/platform/tenantCapabilities.js';

/**
 * Ensures the resolved tenant business is active and within its allowed subscription access mode.
 * Does not alter Super Admin platform routes (skipped when isPlatformAdmin is true).
 */
export async function requireTenantActive(req, res, next) {
  try {
    if (!req.user) {
      return next();
    }
    if (req.user.isPlatformAdmin) {
      return next();
    }
    if (!req.dealershipId) {
      return next(new ForbiddenError('No active business context resolved for this request.'));
    }

    const caps = await resolveTenantCapabilities(req.dealershipId);
    if (!caps) {
      return next(new ForbiddenError('Business account not found.'));
    }

    const { tenant } = caps;
    if (tenant.status === 'suspended') {
      const err = new ForbiddenError(
        tenant.suspensionReason
          ? `This business account is suspended: ${tenant.suspensionReason}`
          : 'This business account is currently suspended. Please contact platform support.'
      );
      err.code = 'TENANT_SUSPENDED';
      return next(err);
    }
    if (tenant.status === 'pending') {
      const err = new ForbiddenError('This business account is pending activation.');
      err.code = 'TENANT_PENDING';
      return next(err);
    }
    if (tenant.status === 'archived') {
      const err = new ForbiddenError('This business account has been archived.');
      err.code = 'TENANT_ARCHIVED';
      return next(err);
    }

    const mode = tenant.subscription?.effectiveAccessMode || 'full';
    if (mode === 'blocked') {
      const err = new ForbiddenError(
        tenant.subscription?.warningMessage || 'Subscription access is currently restricted.'
      );
      err.code = 'SUBSCRIPTION_BLOCKED';
      return next(err);
    }

    if (mode === 'read_only' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
      const err = new ForbiddenError(
        tenant.subscription?.warningMessage || 'Workspace is in read-only mode due to an expired subscription grace period.'
      );
      err.code = 'SUBSCRIPTION_READ_ONLY';
      return next(err);
    }

    req.tenantCapabilities = caps;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Enforces that a specific platform module is enabled for the current tenant.
 * Must run after authenticate / requireAuth.
 */
export function requireModule(moduleKey) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next();
      }
      if (req.user.isPlatformAdmin) {
        const err = new ForbiddenError('Platform Super Admin accounts are separated from tenant operational workspaces.');
        err.code = 'PLATFORM_ADMIN_NO_TENANT_ACCESS';
        return next(err);
      }
      if (!req.tenantCapabilities) {
        await new Promise((resolve, reject) => {
          requireTenantActive(req, res, (err) => (err ? reject(err) : resolve()));
        });
      }

      const modules = req.tenantCapabilities?.modules || {};
      if (modules[moduleKey] !== true) {
        const err = new ForbiddenError(`Module '${moduleKey}' is not enabled for this business edition.`);
        err.code = 'MODULE_DISABLED';
        return next(err);
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Enforces that a specific granular feature is enabled for the current tenant.
 * Must run after authenticate / requireAuth.
 */
export function requireFeature(featureKey) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next();
      }
      if (req.user.isPlatformAdmin) {
        const err = new ForbiddenError('Platform Super Admin accounts are separated from tenant operational workspaces.');
        err.code = 'PLATFORM_ADMIN_NO_TENANT_ACCESS';
        return next(err);
      }
      if (!req.tenantCapabilities) {
        await new Promise((resolve, reject) => {
          requireTenantActive(req, res, (err) => (err ? reject(err) : resolve()));
        });
      }

      const features = req.tenantCapabilities?.features || {};
      if (features[featureKey] !== true) {
        const err = new ForbiddenError(`Feature '${featureKey}' is not enabled for this business.`);
        err.code = 'FEATURE_DISABLED';
        return next(err);
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
