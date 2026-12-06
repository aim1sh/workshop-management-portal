import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  GitBranch,
  Layers,
  Loader2,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Badge, Button, CardHead, PageHeading } from "../../components/ui"

const DRAFT_STORAGE_KEY = "autocare_onboard_draft_v1"

const BUSINESS_TYPES = [
  { value: "independent_workshop", label: "Independent Workshop" },
  { value: "vehicle_dealership", label: "Vehicle Dealership" },
  { value: "3s_dealership_workshop", label: "3S Dealership & Workshop" },
  { value: "fleet_maintenance", label: "Fleet Maintenance" },
]

const EDITION_META: Record<
  string,
  { intendedFor: string; highlights: string[]; keyDiff: string }
> = {
  workshop: {
    intendedFor: "Independent automotive workshops & service centers",
    highlights: [
      "Bookings, Workboard, Work Orders & Approvals",
      "Customers, Vehicles, Service Catalog & Invoicing",
      "Parts Inventory, Suppliers, Purchase Orders & Expenses",
      "Optional Growth modules (Offers, Redemptions, Reviews)",
    ],
    keyDiff: "Focused on service bay & workshop operations; dealer showroom modules excluded by default.",
  },
  dealer: {
    intendedFor: "Vehicle showrooms & sales dealerships",
    highlights: [
      "Customer Leads / CRM & Customer 360",
      "Vehicle Showroom Stock, Sales Bookings & PBOs",
      "Booking Cancellations, Refunds & Delivery Gate Passes",
      "Sales Reports, RBAC & Audit Trail",
    ],
    keyDiff: "Focused on vehicle sales & showroom inventory; workshop service modules excluded by default.",
  },
  erp: {
    intendedFor: "Full 3S Dealerships combining Sales, Service, Spare Parts & Finance",
    highlights: [
      "All AutoCare Dealer + All AutoCare Workshop modules",
      "Shared Customer, Vehicle & Cashier records across departments",
      "Integrated Inventory, GRN/Purchasing & General Ledger Accounting",
      "Insurance Claims, Consolidated Reports & Audit Trail",
    ],
    keyDiff: "Complete integrated automotive ERP with cross-department data flow.",
  },
  custom: {
    intendedFor: "Specialized businesses needing a tailored module & page configuration",
    highlights: [
      "Start blank (Core only) or clone from Workshop, Dealer, or ERP",
      "Granular module, sub-feature & navigation page selection",
      "Real-time dependency validation & conflict prevention",
      "Uses the same canonical Module & Feature Registry",
    ],
    keyDiff: "Full Super Admin control over every permitted module, feature, and page.",
  },
}

const STEPS = [
  { id: 1, label: "Business Info" },
  { id: 2, label: "Product Edition" },
  { id: 3, label: "Preview & Config" },
  { id: 4, label: "Subscription" },
  { id: 5, label: "Administrator" },
  { id: 6, label: "Review & Confirm" },
  { id: 7, label: "Complete" },
]

export function categoryLabel(cat: string) {
  const map: Record<string, string> = {
    core: "Dashboard & Core",
    operations: "Workshop Operations",
    workshop: "Workshop Operations",
    dealer: "Dealership Operations",
    sales: "Dealership Operations",
    crm: "Customers & Vehicles",
    customers: "Customers & Vehicles",
    billing: "Services & Billing",
    inventory: "Inventory & Purchasing",
    team: "Team & Permissions",
    finance: "Cashier & Finance",
    accounting: "Cashier & Finance",
    growth: "Growth",
    insights: "Reporting & Analytics",
    reports: "Reporting & Analytics",
    admin: "Administration",
    insurance: "Insurance & Claims",
  }
  return map[cat?.toLowerCase()] || (cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : "General")
}

function passwordScore(pw: string) {
  let score = 0
  if (pw.length >= 8) score++
  if (/[A-Z]/.test(pw)) score++
  if (/[a-z]/.test(pw)) score++
  if (/[0-9]/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  return score
}

interface CatalogData {
  editions: any[]
  modules: any[]
  features: any[]
  featureDependencies: any[]
  pages: any[]
  defaults: { defaultEditionKey?: string; defaultTrialDays?: number; defaultGracePeriodDays?: number }
  subscriptionPlans: Array<{ key: string; name: string; description: string }>
}

export default function BusinessOnboardingPage({ notify }: { notify: (msg: string) => void }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [catalog, setCatalog] = useState<CatalogData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")

  // Load non-sensitive draft from sessionStorage
  const savedDraft = useMemo(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }, [])

  const [step, setStep] = useState<number>(savedDraft?.step && savedDraft.step < 7 ? savedDraft.step : 1)
  const [biz, setBiz] = useState(
    savedDraft?.biz || {
      dealershipName: "",
      dealershipCode: "",
      businessType: "independent_workshop",
      country: "Pakistan",
      city: "",
      email: "",
      phone: "",
      address: "",
    }
  )

  const preselectedEdition = searchParams.get("edition")
  const [editionKey, setEditionKey] = useState<string>(preselectedEdition || savedDraft?.editionKey || "workshop")
  const [moduleOverrides, setModuleOverrides] = useState<Record<string, boolean>>(savedDraft?.moduleOverrides || {})
  const [featureOverrides, setFeatureOverrides] = useState<Record<string, boolean>>(savedDraft?.featureOverrides || {})
  const [pageOverrides, setPageOverrides] = useState<Record<string, boolean>>(savedDraft?.pageOverrides || {})
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({})
  const [pendingEditionSwitch, setPendingEditionSwitch] = useState<{ nextKey: string; lostModules: string[] } | null>(null)

  const [sub, setSub] = useState(
    savedDraft?.sub || {
      subscriptionPlan: "standard",
      subscriptionStatus: "active" as "active" | "trial" | "past_due" | "cancelled" | "expired",
      status: "active" as "active" | "pending",
      trialDays: 14,
      gracePeriodDays: 7,
      restrictedAccessPolicy: "read_only" as "warn_only" | "read_only" | "suspended",
      subscriptionEndsAt: "",
    }
  )

  const [admin, setAdmin] = useState({
    directorName: savedDraft?.admin?.directorName || "",
    directorEmail: savedDraft?.admin?.directorEmail || "",
    directorPassword: "",
    confirmPassword: "",
  })

  const [confirmed, setConfirmed] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [warnings, setWarnings] = useState<string[]>([])
  const [validating, setValidating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [createdResult, setCreatedResult] = useState<any>(null)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)

  useEffect(() => {
    setLoading(true)
    fetchBackendApi<CatalogData>("platform/onboarding/catalog")
      .then((res) => {
        if (res) {
          setCatalog(res)
          if (!savedDraft?.sub && res.defaults) {
            setSub((prev: any) => ({
              ...prev,
              trialDays: res.defaults.defaultTrialDays || 14,
              gracePeriodDays: res.defaults.defaultGracePeriodDays || 7,
            }))
          }
        }
      })
      .catch((err: any) => setLoadError(err?.message || "Failed to load product catalog"))
      .finally(() => setLoading(false))
  }, [])

  // Persist non-sensitive draft to sessionStorage (NEVER passwords)
  useEffect(() => {
    if (step === 7) return
    try {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          step,
          biz,
          editionKey,
          moduleOverrides,
          featureOverrides,
          pageOverrides,
          sub,
          admin: { directorName: admin.directorName, directorEmail: admin.directorEmail },
        })
      )
    } catch {
      // Ignore storage quota errors
    }
  }, [step, biz, editionKey, moduleOverrides, featureOverrides, pageOverrides, sub, admin.directorName, admin.directorEmail])

  const hasUnsavedInput = Boolean(
    step < 7 && (biz.dealershipName || biz.dealershipCode || biz.email || admin.directorName || admin.directorEmail)
  )

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedInput) {
        e.preventDefault()
        e.returnValue = ""
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [hasUnsavedInput])

  const selectedEdition = useMemo(
    () => catalog?.editions.find((e) => e.key === editionKey) || catalog?.editions[0] || null,
    [catalog, editionKey]
  )

  // Compute effective modules, features, and sidebar pages from canonical registry + overrides
  const effectiveState = useMemo(() => {
    if (!catalog || !selectedEdition) {
      return {
        modules: [] as any[],
        moduleMap: new Map<string, boolean>(),
        features: [] as any[],
        pages: [] as any[],
        dependencyErrors: [] as Array<{ moduleKey: string; moduleName: string; missingKey: string; missingName: string }>,
        counts: { included: 0, optionalEnabled: 0, notIncluded: 0, unimplemented: 0, enabledFeatures: 0 },
      }
    }

    const edModByKey = new Map<string, any>((selectedEdition.modules || []).map((em: any) => [em.module_key, em]))
    const edFeatByKey = new Map<string, any>((selectedEdition.features || []).map((ef: any) => [ef.feature_key, ef]))
    const modByKey = new Map<string, any>(catalog.modules.map((m) => [m.key, m]))

    const moduleMap = new Map<string, boolean>()
    const resolvedModules = catalog.modules.map((m) => {
      const em = edModByKey.get(m.key)
      const availability = selectedEdition.key === "custom" ? "optional" : (em?.availability || "unavailable")
      const defaultEnabled = Boolean(m.is_core || em?.default_enabled)
      const hasOverride = Object.prototype.hasOwnProperty.call(moduleOverrides, m.key)
      const effectiveEnabled = m.is_core
        ? true
        : hasOverride
          ? Boolean(moduleOverrides[m.key])
          : defaultEnabled

      let statusLabel = "Not Included"
      if (!m.is_implemented) {
        statusLabel = "Unavailable / Not Yet Implemented"
      } else if (m.is_core || (availability === "included" && defaultEnabled && !hasOverride)) {
        statusLabel = "Included by Edition"
      } else if (hasOverride && effectiveEnabled) {
        statusLabel = "Enabled by Super Admin"
      } else if (availability === "optional" && !effectiveEnabled) {
        statusLabel = "Optional"
      } else if (effectiveEnabled) {
        statusLabel = "Included by Edition"
      }

      moduleMap.set(m.key, effectiveEnabled)
      return {
        ...m,
        availability,
        defaultEnabled,
        hasOverride,
        effectiveEnabled,
        statusLabel,
        canToggle: !m.is_core && m.is_implemented && (selectedEdition.key === "custom" || availability === "optional" || availability === "included"),
      }
    })

    const dependencyErrors: Array<{ moduleKey: string; moduleName: string; missingKey: string; missingName: string }> = []
    for (const m of resolvedModules) {
      if (!m.effectiveEnabled) continue
      for (const depKey of m.depends_on || []) {
        if (!moduleMap.get(depKey)) {
          dependencyErrors.push({
            moduleKey: m.key,
            moduleName: m.name,
            missingKey: depKey,
            missingName: modByKey.get(depKey)?.name || depKey,
          })
        }
      }
    }

    const resolvedFeatures = catalog.features.map((f) => {
      const modOn = Boolean(moduleMap.get(f.module_key))
      const ef = edFeatByKey.get(f.key)
      const defaultOn = Boolean(ef ? ef.default_enabled : f.default_enabled)
      const hasOv = Object.prototype.hasOwnProperty.call(featureOverrides, f.key)
      const effectiveEnabled = modOn && (hasOv ? Boolean(featureOverrides[f.key]) : defaultOn)
      return { ...f, effectiveEnabled, moduleEnabled: modOn }
    })
    const featMap = new Map(resolvedFeatures.map((f) => [f.key, f.effectiveEnabled]))

    const resolvedPages = catalog.pages
      .map((p) => {
        const modOn = Boolean(moduleMap.get(p.module_key))
        const featOn = !p.feature_key || Boolean(featMap.get(p.feature_key))
        const hasOv = Object.prototype.hasOwnProperty.call(pageOverrides, p.key)
        const configuredVisible = hasOv ? Boolean(pageOverrides[p.key]) : Boolean(p.is_default_visible)
        return {
          ...p,
          moduleEnabled: modOn,
          configuredVisible,
          effectiveVisible: Boolean(modOn && featOn && configuredVisible),
        }
      })
      .sort((a, b) => (a.default_order || 100) - (b.default_order || 100))

    const counts = {
      included: resolvedModules.filter((m) => m.effectiveEnabled && !m.hasOverride).length,
      optionalEnabled: resolvedModules.filter((m) => m.effectiveEnabled && m.hasOverride).length,
      notIncluded: resolvedModules.filter((m) => !m.effectiveEnabled && m.is_implemented).length,
      unimplemented: resolvedModules.filter((m) => !m.is_implemented).length,
      enabledFeatures: resolvedFeatures.filter((f) => f.effectiveEnabled).length,
    }

    return { modules: resolvedModules, moduleMap, features: resolvedFeatures, pages: resolvedPages, dependencyErrors, counts }
  }, [catalog, selectedEdition, moduleOverrides, featureOverrides, pageOverrides])

  function requestEditionChange(nextKey: string, goToPreview = false) {
    if (nextKey === editionKey) {
      if (goToPreview) setStep(3)
      return
    }
    // Check if switching removes currently enabled modules
    const nextEd = catalog?.editions.find((e) => e.key === nextKey)
    if (nextEd && catalog) {
      const nextModDefaults = new Set(
        (nextEd.modules || []).filter((em: any) => em.default_enabled).map((em: any) => em.module_key)
      )
      const lost = effectiveState.modules
        .filter((m) => m.effectiveEnabled && !m.is_core && !nextModDefaults.has(m.key))
        .map((m) => m.name)

      if (lost.length > 0 && nextKey !== "custom") {
        setPendingEditionSwitch({ nextKey, lostModules: lost })
        return
      }
    }
    applyEditionChange(nextKey, goToPreview)
  }

  function applyEditionChange(nextKey: string, goToPreview = false) {
    setEditionKey(nextKey)
    setModuleOverrides({})
    setFeatureOverrides({})
    setPageOverrides({})
    setPendingEditionSwitch(null)
    if (goToPreview) setStep(3)
  }

  function cloneTemplateForCustom(templateKey: "blank" | "workshop" | "dealer" | "erp") {
    if (!catalog) return
    if (templateKey === "blank") {
      const next: Record<string, boolean> = {}
      for (const m of catalog.modules) {
        if (!m.is_core) next[m.key] = false
      }
      setModuleOverrides(next)
      notify("Custom configuration reset to Core modules only.")
      return
    }
    const tpl = catalog.editions.find((e) => e.key === templateKey)
    if (!tpl) return
    const next: Record<string, boolean> = {}
    for (const m of catalog.modules) {
      if (m.is_core) continue
      const em = (tpl.modules || []).find((x: any) => x.module_key === m.key)
      next[m.key] = Boolean(em?.default_enabled)
    }
    setModuleOverrides(next)
    notify(`Loaded '${tpl.name}' defaults into Custom Edition builder.`)
  }

  function toggleModuleWithDeps(modKey: string, enable: boolean) {
    if (!catalog) return
    const next = { ...moduleOverrides, [modKey]: enable }
    if (enable) {
      // Auto-include transitive dependencies when enabling
      const queue = [modKey]
      const modByKey = new Map(catalog.modules.map((m) => [m.key, m]))
      while (queue.length > 0) {
        const cur = queue.shift()!
        const m = modByKey.get(cur)
        for (const dep of m?.depends_on || []) {
          if (!effectiveState.moduleMap.get(dep) && !next[dep]) {
            next[dep] = true
            queue.push(dep)
          }
        }
      }
    }
    setModuleOverrides(next)
  }

  async function validateStep1AndContinue() {
    const errs: Record<string, string> = {}
    if (!biz.dealershipName.trim() || biz.dealershipName.trim().length < 3) errs.dealershipName = "Business name must be at least 3 characters."
    if (!biz.dealershipCode.trim() || biz.dealershipCode.trim().length < 2) errs.dealershipCode = "Business code is required (2–20 chars)."
    if (!biz.country.trim()) errs.country = "Country is required."
    if (!biz.city.trim() || biz.city.trim().length < 2) errs.city = "City is required."
    if (!biz.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(biz.email.trim())) errs.email = "Valid business email is required."
    if (!biz.phone.trim()) errs.phone = "Contact phone number is required."

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs)
      return
    }

    setValidating(true)
    setFieldErrors({})
    setWarnings([])
    try {
      const res = await fetchBackendApi<{ valid: boolean; errors: Record<string, string>; warnings: string[] }>(
        "platform/tenants/validate",
        {
          method: "POST",
          body: JSON.stringify({ dealershipCode: biz.dealershipCode.trim().toUpperCase(), email: biz.email.trim() }),
        }
      )
      if (res?.warnings?.length) setWarnings(res.warnings)
      if (res && !res.valid) {
        setFieldErrors(res.errors || {})
        return
      }
      setBiz((prev: any) => ({ ...prev, dealershipCode: prev.dealershipCode.trim().toUpperCase() }))
      setStep(2)
    } catch (err: any) {
      setFieldErrors({ form: err?.message || "Validation failed" })
    } finally {
      setValidating(false)
    }
  }

  async function validateStep5AndContinue() {
    const errs: Record<string, string> = {}
    if (!admin.directorName.trim() || admin.directorName.trim().length < 2) errs.directorName = "Administrator full name is required."
    if (!admin.directorEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin.directorEmail.trim())) {
      errs.directorEmail = "Valid administrator login email is required."
    }
    if (admin.directorPassword.length < 8) {
      errs.directorPassword = "Password must be at least 8 characters."
    } else if (passwordScore(admin.directorPassword) < 3) {
      errs.directorPassword = "Use a stronger password combining letters, numbers, and symbols."
    }
    if (admin.directorPassword !== admin.confirmPassword) {
      errs.confirmPassword = "Passwords do not match."
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs)
      return
    }

    setValidating(true)
    setFieldErrors({})
    try {
      const res = await fetchBackendApi<{ valid: boolean; errors: Record<string, string> }>(
        "platform/tenants/validate",
        {
          method: "POST",
          body: JSON.stringify({ directorEmail: admin.directorEmail.trim().toLowerCase() }),
        }
      )
      if (res && !res.valid) {
        setFieldErrors(res.errors || {})
        return
      }
      setStep(6)
    } catch (err: any) {
      setFieldErrors({ form: err?.message || "Failed to validate administrator email" })
    } finally {
      setValidating(false)
    }
  }

  async function handleFinalCreate() {
    if (!confirmed) {
      setSubmitError("Please confirm that you want to create this business account and initial administrator.")
      return
    }
    setSubmitting(true)
    setSubmitError("")
    try {
      const modOverridesPayload = Object.entries(moduleOverrides).map(([moduleKey, isEnabled]) => ({
        moduleKey,
        isEnabled,
        explicitGrant: editionKey === "custom",
      }))
      const featOverridesPayload = Object.entries(featureOverrides).map(([featureKey, isEnabled]) => ({
        featureKey,
        isEnabled,
      }))
      const pageOverridesPayload = Object.entries(pageOverrides).map(([pageKey, isVisible]) => ({
        pageKey,
        isVisible,
      }))

      const res = await fetchBackendApi<any>("platform/tenants", {
        method: "POST",
        body: JSON.stringify({
          dealershipName: biz.dealershipName.trim(),
          dealershipCode: biz.dealershipCode.trim().toUpperCase(),
          businessType: biz.businessType,
          country: biz.country.trim(),
          city: biz.city.trim(),
          email: biz.email.trim(),
          phone: biz.phone.trim(),
          address: biz.address.trim(),
          editionKey,
          moduleOverrides: modOverridesPayload,
          featureOverrides: featOverridesPayload,
          pageOverrides: pageOverridesPayload,
          subscriptionPlan: sub.subscriptionPlan,
          subscriptionStatus: sub.subscriptionStatus,
          status: sub.status,
          trialDays: Number(sub.trialDays || 14),
          gracePeriodDays: Number(sub.gracePeriodDays || 7),
          restrictedAccessPolicy: sub.restrictedAccessPolicy,
          subscriptionEndsAt: sub.subscriptionEndsAt || null,
          directorName: admin.directorName.trim(),
          directorEmail: admin.directorEmail.trim().toLowerCase(),
          directorPassword: admin.directorPassword,
        }),
      })

      sessionStorage.removeItem(DRAFT_STORAGE_KEY)
      setCreatedResult(res)
      setStep(7)
      notify(res?.message || "Business account created successfully.")
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to create business account. No partial records were committed.")
    } finally {
      setSubmitting(false)
    }
  }

  function handleCancelRequest() {
    if (hasUnsavedInput) {
      setShowCancelConfirm(true)
    } else {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY)
      navigate("/platform/businesses")
    }
  }

  function resetWizardForAnother() {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY)
    setBiz({ dealershipName: "", dealershipCode: "", businessType: "independent_workshop", country: "Pakistan", city: "", email: "", phone: "", address: "" })
    setEditionKey("workshop")
    setModuleOverrides({})
    setFeatureOverrides({})
    setPageOverrides({})
    setAdmin({ directorName: "", directorEmail: "", directorPassword: "", confirmPassword: "" })
    setConfirmed(false)
    setCreatedResult(null)
    setFieldErrors({})
    setSubmitError("")
    setStep(1)
  }

  const groupedModules = useMemo(() => {
    const groups = new Map<string, any[]>()
    for (const m of effectiveState.modules) {
      const label = categoryLabel(m.category)
      if (!groups.has(label)) groups.set(label, [])
      groups.get(label)!.push(m)
    }
    return Array.from(groups.entries())
  }, [effectiveState.modules])

  const groupedSidebarPreview = useMemo(() => {
    const groups = new Map<string, any[]>()
    for (const p of effectiveState.pages.filter((x) => x.effectiveVisible)) {
      const g = p.default_group || "MAIN"
      if (!groups.has(g)) groups.set(g, [])
      groups.get(g)!.push(p)
    }
    return Array.from(groups.entries())
  }, [effectiveState.pages])

  if (loading) {
    return (
      <div className="panel" style={{ padding: "48px", textAlign: "center" }}>
        <Loader2 size={22} className="animate-spin" style={{ margin: "0 auto 10px" }} />
        <p className="muted">Loading AutoCare Product Editions & Module Registry...</p>
      </div>
    )
  }

  if (loadError || !catalog) {
    return (
      <div className="panel" style={{ padding: "32px" }}>
        <ShieldAlert size={24} style={{ color: "var(--red)", marginBottom: "8px" }} />
        <h3>Unable to load onboarding catalog</h3>
        <p className="muted">{loadError || "Registry unavailable."}</p>
        <Button variant="secondary" onClick={() => navigate("/platform/businesses")} style={{ marginTop: "12px" }}>
          <ArrowLeft size={14} /> Back to Businesses
        </Button>
      </div>
    )
  }

  return (
    <>
      <PageHeading
        title="Onboard New Business Account"
        description="Provision a new dealership or workshop tenant with its product edition, module capabilities, subscription policy, and initial administrator."
      >
        {step < 7 && (
          <>
            <Button variant="ghost" onClick={handleCancelRequest}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => (step === 1 ? handleCancelRequest() : setStep(step - 1))}
            >
              <ArrowLeft size={14} /> {step === 1 ? "Back to Businesses" : "Previous Step"}
            </Button>
          </>
        )}
      </PageHeading>

      {/* Unsaved Cancel Confirmation Banner */}
      {showCancelConfirm && (
        <div
          className="panel"
          role="alert"
          style={{ marginBottom: "16px", background: "#fffbeb", borderColor: "#fde68a", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "13px" }}>
            <AlertTriangle size={18} color="#b45309" />
            <span>You have unsaved onboarding progress. Abandon and return to Businesses?</span>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <Button variant="secondary" onClick={() => setShowCancelConfirm(false)}>Stay Here</Button>
            <Button
              variant="primary"
              onClick={() => {
                sessionStorage.removeItem(DRAFT_STORAGE_KEY)
                navigate("/platform/businesses")
              }}
            >
              Discard & Return
            </Button>
          </div>
        </div>
      )}

      {/* 7-Step Progress Bar */}
      <nav aria-label="Onboarding progress" className="panel" style={{ marginBottom: "18px", padding: "14px 18px" }}>
        <ol style={{ display: "flex", gap: "8px", listStyle: "none", margin: 0, padding: 0, overflowX: "auto" }}>
          {STEPS.map((s) => {
            const isDone = step > s.id
            const isCurrent = step === s.id
            const canJump = isDone && step < 7
            return (
              <li key={s.id} style={{ flex: "1 0 auto" }}>
                <button
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && setStep(s.id)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: isCurrent ? "1px solid var(--brand)" : "1px solid var(--border)",
                    background: isCurrent ? "var(--orange-bg)" : isDone ? "#f0fdf4" : "#f7f8fa",
                    color: isCurrent ? "var(--brand)" : isDone ? "#15803d" : "#6b7280",
                    fontSize: "12px",
                    fontWeight: isCurrent || isDone ? 600 : 500,
                    cursor: canJump ? "pointer" : "default",
                    textAlign: "left",
                  }}
                >
                  <span
                    style={{
                      width: "20px",
                      height: "20px",
                      borderRadius: "50%",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "11px",
                      fontWeight: 700,
                      background: isCurrent ? "var(--brand)" : isDone ? "#16a34a" : "#e5e7eb",
                      color: isCurrent || isDone ? "#fff" : "#4b5563",
                      flexShrink: 0,
                    }}
                  >
                    {isDone ? <Check size={12} /> : s.id}
                  </span>
                  <span>{s.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {/* ============================================================
          STEP 1 — Business Information
         ============================================================ */}
      {step === 1 && (
        <div className="panel">
          <CardHead title="Step 1 · Business Information" />
          <p className="muted" style={{ fontSize: "12px", marginBottom: "16px" }}>
            <strong>Note:</strong> Business Type describes what the business does; Product Edition (Step 2) determines which AutoCare capabilities it receives. They are selected independently.
          </p>

          {fieldErrors.form && (
            <div style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "12px" }}>
              {fieldErrors.form}
            </div>
          )}
          {warnings.length > 0 && (
            <div style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: "12px" }}>
              {warnings.map((w, i) => <div key={i}>{w}</div>)}
            </div>
          )}

          <div className="form" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
            <label>
              Business Name *
              <input
                value={biz.dealershipName}
                onChange={(e) => setBiz({ ...biz, dealershipName: e.target.value })}
                placeholder="e.g. Crescent Motors Lahore"
                aria-invalid={Boolean(fieldErrors.dealershipName)}
              />
              {fieldErrors.dealershipName && <small style={{ color: "var(--red)" }}>{fieldErrors.dealershipName}</small>}
            </label>

            <label>
              Business Code * (Unique Identifier)
              <input
                value={biz.dealershipCode}
                onChange={(e) => setBiz({ ...biz, dealershipCode: e.target.value.toUpperCase() })}
                placeholder="e.g. CM-LHR"
                aria-invalid={Boolean(fieldErrors.dealershipCode)}
              />
              {fieldErrors.dealershipCode && <small style={{ color: "var(--red)" }}>{fieldErrors.dealershipCode}</small>}
            </label>

            <label>
              Business Type *
              <select value={biz.businessType} onChange={(e) => setBiz({ ...biz, businessType: e.target.value })}>
                {BUSINESS_TYPES.map((bt) => (
                  <option key={bt.value} value={bt.value}>{bt.label}</option>
                ))}
              </select>
            </label>

            <label>
              Country *
              <input value={biz.country} onChange={(e) => setBiz({ ...biz, country: e.target.value })} placeholder="Pakistan" />
              {fieldErrors.country && <small style={{ color: "var(--red)" }}>{fieldErrors.country}</small>}
            </label>

            <label>
              City *
              <input value={biz.city} onChange={(e) => setBiz({ ...biz, city: e.target.value })} placeholder="e.g. Lahore" />
              {fieldErrors.city && <small style={{ color: "var(--red)" }}>{fieldErrors.city}</small>}
            </label>

            <label>
              Business Email *
              <input type="email" value={biz.email} onChange={(e) => setBiz({ ...biz, email: e.target.value })} placeholder="info@business.example" />
              {fieldErrors.email && <small style={{ color: "var(--red)" }}>{fieldErrors.email}</small>}
            </label>

            <label>
              Phone *
              <input type="tel" value={biz.phone} onChange={(e) => setBiz({ ...biz, phone: e.target.value })} placeholder="+92 300 1234567" />
              {fieldErrors.phone && <small style={{ color: "var(--red)" }}>{fieldErrors.phone}</small>}
            </label>

            <label style={{ gridColumn: "1 / -1" }}>
              Street Address
              <input value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} placeholder="Main Boulevard, Industrial Area" />
            </label>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "22px", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
            <Button variant="secondary" onClick={handleCancelRequest}>
              <ArrowLeft size={14} /> Back to Businesses
            </Button>
            <Button variant="primary" onClick={validateStep1AndContinue} disabled={validating}>
              {validating ? "Validating..." : "Continue to Product Edition"} <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 2 — Choose Product Edition
         ============================================================ */}
      {step === 2 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px" }}>Choose Your AutoCare Product Edition</h2>
              <p className="muted" style={{ fontSize: "12px", margin: "4px 0 0" }}>
                Loaded live from the canonical Module & Feature Registry. Compare editions or inspect full details before selecting.
              </p>
            </div>
            <Link to="/platform/editions/compare">
              <Button variant="secondary"><Layers size={14} /> Compare All Editions</Button>
            </Link>
          </div>

          {pendingEditionSwitch && (
            <div className="panel" role="alert" style={{ marginBottom: "16px", background: "#fffbeb", borderColor: "#fde68a" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                <AlertTriangle size={18} color="#b45309" style={{ flexShrink: 0, marginTop: "2px" }} />
                <div style={{ flex: 1 }}>
                  <strong>Confirm Edition Change</strong>
                  <p style={{ fontSize: "12px", margin: "4px 0 8px" }}>
                    Switching to <strong>{pendingEditionSwitch.nextKey.toUpperCase()}</strong> will remove{" "}
                    <strong>{pendingEditionSwitch.lostModules.length}</strong> currently enabled module(s):{" "}
                    {pendingEditionSwitch.lostModules.slice(0, 8).join(", ")}
                    {pendingEditionSwitch.lostModules.length > 8 ? ` (+${pendingEditionSwitch.lostModules.length - 8} more)` : ""}.
                  </p>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <Button variant="secondary" onClick={() => setPendingEditionSwitch(null)}>Keep Current Edition</Button>
                    <Button variant="primary" onClick={() => applyEditionChange(pendingEditionSwitch.nextKey, false)}>Confirm Switch</Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "18px", marginBottom: "18px" }}>
            {catalog.editions.filter((ed) => ["workshop", "dealer", "erp", "custom"].includes(ed.key)).map((ed) => {
              const isSelected = editionKey === ed.key
              const meta = EDITION_META[ed.key] || { intendedFor: "Automotive businesses", highlights: [], keyDiff: "" }
              const includedMods = (ed.modules || []).filter((m: any) => m.default_enabled)
              const optionalMods = (ed.modules || []).filter((m: any) => m.availability === "optional" && !m.default_enabled)
              return (
                <div
                  key={ed.id}
                  className="panel"
                  style={{
                    padding: "20px",
                    border: isSelected ? "2px solid var(--brand)" : "1px solid var(--border)",
                    background: isSelected ? "#fffaf7" : "var(--surface)",
                    boxShadow: isSelected ? "0 4px 14px rgba(238, 112, 61, 0.08)" : "none",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "14px",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                      <h3 style={{ margin: 0, fontSize: "16px" }}>{ed.name}</h3>
                      {isSelected ? <Badge>Active</Badge> : <Badge>{ed.key.toUpperCase()}</Badge>}
                    </div>
                    <p className="muted" style={{ fontSize: "12px", lineHeight: 1.5, margin: "0 0 10px" }}>
                      {ed.description}
                    </p>
                    <div style={{ fontSize: "11px", padding: "8px 10px", borderRadius: "8px", background: "#f7f8fa", marginBottom: "10px" }}>
                      <strong>Intended for:</strong> {meta.intendedFor}
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px", fontSize: "11px" }}>
                      <Badge>{includedMods.length} Included Modules</Badge>
                      <Badge>{optionalMods.length} Optional</Badge>
                    </div>
                    <ul style={{ margin: "0 0 10px 16px", padding: 0, fontSize: "12px", lineHeight: 1.55 }}>
                      {meta.highlights.map((h, i) => <li key={i}>{h}</li>)}
                    </ul>
                    <p className="muted" style={{ fontSize: "11px", margin: 0 }}>{meta.keyDiff}</p>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "10px", borderTop: "1px solid var(--border)" }}>
                    <Button
                      variant={isSelected ? "primary" : "secondary"}
                      onClick={() => requestEditionChange(ed.key, false)}
                      style={{ width: "100%", justifyContent: "center" }}
                    >
                      {isSelected ? <><Check size={14} /> Selected Edition</> : "Select Edition"}
                    </Button>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <Button
                        variant="ghost"
                        onClick={() => requestEditionChange(ed.key, true)}
                        style={{ flex: 1, justifyContent: "center", fontSize: "11px" }}
                      >
                        <Eye size={13} /> Preview This Edition
                      </Button>
                      <Link to={`/platform/editions/${ed.key}`} style={{ flex: 1, textDecoration: "none" }}>
                        <Button variant="ghost" style={{ width: "100%", justifyContent: "center", fontSize: "11px" }}>
                          View Full Details
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Button variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft size={14} /> Back to Business Info
            </Button>
            <Button variant="primary" onClick={() => setStep(3)}>
              Continue to Preview & Configuration <ArrowRight size={14} />
            </Button>
          </div>
        </>
      )}

      {/* ============================================================
          STEP 3 — Edition Preview & Configuration
         ============================================================ */}
      {step === 3 && selectedEdition && (
        <>
          <div className="panel" style={{ marginBottom: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "18px" }}>Review Edition Configuration · {selectedEdition.name}</h2>
                <p className="muted" style={{ fontSize: "12px", margin: "4px 0 0" }}>{selectedEdition.description}</p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <Badge>{effectiveState.counts.included} Included</Badge>
                <Badge>{effectiveState.counts.optionalEnabled} Super Admin Overrides</Badge>
                <Badge>{effectiveState.counts.enabledFeatures} Active Features</Badge>
                {effectiveState.counts.unimplemented > 0 && <Badge>{effectiveState.counts.unimplemented} Planned / Unimplemented</Badge>}
              </div>
            </div>

            {selectedEdition.key === "custom" && (
              <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--border)", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "12px", fontWeight: 600 }}><Sparkles size={13} style={{ display: "inline" }} /> Custom Edition Starter:</span>
                <Button variant="secondary" onClick={() => cloneTemplateForCustom("blank")}>Start Blank (Core Only)</Button>
                <Button variant="secondary" onClick={() => cloneTemplateForCustom("workshop")}>Clone Workshop</Button>
                <Button variant="secondary" onClick={() => cloneTemplateForCustom("dealer")}>Clone Dealer</Button>
                <Button variant="secondary" onClick={() => cloneTemplateForCustom("erp")}>Clone ERP</Button>
              </div>
            )}
          </div>

          {effectiveState.dependencyErrors.length > 0 && (
            <div className="panel" role="alert" style={{ marginBottom: "16px", background: "#fef2f2", borderColor: "#fecaca" }}>
              <strong style={{ color: "#991b1b", fontSize: "13px" }}>
                <GitBranch size={14} style={{ display: "inline", marginRight: "6px" }} />
                Dependency Conflict Detected ({effectiveState.dependencyErrors.length})
              </strong>
              <ul style={{ margin: "6px 0 8px 18px", fontSize: "12px", color: "#991b1b" }}>
                {effectiveState.dependencyErrors.map((d, i) => (
                  <li key={i}>
                    <strong>{d.moduleName}</strong> requires <strong>{d.missingName}</strong> (<code>{d.missingKey}</code>) to be enabled.
                  </li>
                ))}
              </ul>
              <Button
                variant="primary"
                onClick={() => {
                  const next = { ...moduleOverrides }
                  for (const d of effectiveState.dependencyErrors) next[d.missingKey] = true
                  setModuleOverrides(next)
                }}
              >
                Auto-Enable Required Dependencies
              </Button>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: "16px", alignItems: "start", marginBottom: "16px" }}>
            <div className="panel">
              <CardHead title="Module-by-Module Capabilities" count={effectiveState.modules.length} />
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {groupedModules.map(([cat, mods]) => {
                  const isOpen = expandedCats[cat] ?? true
                  const enabledInCat = mods.filter((m) => m.effectiveEnabled).length
                  return (
                    <div key={cat} style={{ border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden" }}>
                      <button
                        type="button"
                        onClick={() => setExpandedCats((prev) => ({ ...prev, [cat]: !isOpen }))}
                        style={{
                          width: "100%",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 14px",
                          background: "#f7f8fa",
                          border: 0,
                          cursor: "pointer",
                          fontWeight: 600,
                          fontSize: "13px",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {cat}
                        </span>
                        <span className="muted" style={{ fontSize: "11px" }}>{enabledInCat}/{mods.length} enabled</span>
                      </button>

                      {isOpen && (
                        <div style={{ padding: "8px 14px" }}>
                          {mods.map((m) => {
                            const modFeats = effectiveState.features.filter((f) => f.module_key === m.key)
                            return (
                              <div
                                key={m.key}
                                style={{
                                  padding: "10px 0",
                                  borderBottom: "1px solid var(--border)",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: "6px",
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                                  <div>
                                    <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", cursor: m.canToggle ? "pointer" : "default", fontWeight: 600, fontSize: "13px" }}>
                                      <input
                                        type="checkbox"
                                        checked={m.effectiveEnabled}
                                        disabled={!m.canToggle}
                                        onChange={(e) => toggleModuleWithDeps(m.key, e.target.checked)}
                                      />
                                      {m.name}
                                    </label>
                                    <div className="muted" style={{ fontSize: "11px", marginLeft: "24px" }}>
                                      {m.description || m.key}
                                      {(m.depends_on || []).length > 0 && (
                                        <span> · Requires: {m.depends_on.join(", ")}</span>
                                      )}
                                    </div>
                                  </div>
                                  <Badge>{m.statusLabel}</Badge>
                                </div>

                                {m.effectiveEnabled && modFeats.length > 0 && (
                                  <div style={{ marginLeft: "24px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                    {modFeats.map((f) => (
                                      <label
                                        key={f.key}
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: "5px",
                                          fontSize: "11px",
                                          padding: "3px 8px",
                                          borderRadius: "6px",
                                          background: "#f7f8fa",
                                          border: "1px solid var(--border)",
                                          cursor: selectedEdition.key === "custom" || f.is_optional ? "pointer" : "default",
                                        }}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={f.effectiveEnabled}
                                          disabled={selectedEdition.key !== "custom" && !f.is_optional}
                                          onChange={(e) => setFeatureOverrides((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                                        />
                                        {f.name}
                                      </label>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Live Effective Tenant Sidebar Preview */}
            <div className="panel">
              <CardHead title="Live Workspace Sidebar Preview" count={effectiveState.pages.filter((p) => p.effectiveVisible).length} />
              <p className="muted" style={{ fontSize: "11px", marginBottom: "10px" }}>
                Generated directly from the effective module & page configuration that the new business admin will see after sign-in.
              </p>
              <div style={{ background: "#1b1d22", color: "#e5e7eb", borderRadius: "10px", padding: "14px", fontSize: "12px" }}>
                <div style={{ fontWeight: 700, marginBottom: "10px", paddingBottom: "8px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
                  {biz.dealershipName || "New Business"} · <span style={{ color: "var(--brand)" }}>{selectedEdition.name}</span>
                </div>
                {groupedSidebarPreview.map(([grp, pages]) => (
                  <div key={grp} style={{ marginBottom: "10px" }}>
                    <div style={{ fontSize: "10px", textTransform: "uppercase", opacity: 0.55, marginBottom: "4px", letterSpacing: "0.05em" }}>{grp}</div>
                    {pages.map((p) => (
                      <div key={p.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 8px", borderRadius: "6px", background: "rgba(255,255,255,0.04)", marginBottom: "3px" }}>
                        <span>{p.default_label}</span>
                        {selectedEdition.key === "custom" && (
                          <button
                            type="button"
                            onClick={() => setPageOverrides((prev) => ({ ...prev, [p.key]: false }))}
                            style={{ background: "transparent", border: 0, color: "#9ca3af", fontSize: "10px", cursor: "pointer" }}
                          >
                            Hide
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="panel" style={{ display: "flex", justifyContent: "space-between" }}>
            <Button variant="secondary" onClick={() => setStep(2)}>
              <ArrowLeft size={14} /> Back to Edition Selection
            </Button>
            <Button
              variant="primary"
              disabled={effectiveState.dependencyErrors.length > 0}
              onClick={() => setStep(4)}
            >
              Continue to Subscription & Access <ArrowRight size={14} />
            </Button>
          </div>
        </>
      )}

      {/* ============================================================
          STEP 4 — Subscription & Access
         ============================================================ */}
      {step === 4 && (
        <div className="panel">
          <CardHead title="Step 4 · Subscription & Account Activation" />
          <div className="form" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
            <label>
              Subscription Plan
              <select value={sub.subscriptionPlan} onChange={(e) => setSub({ ...sub, subscriptionPlan: e.target.value })}>
                {catalog.subscriptionPlans.map((pl) => (
                  <option key={pl.key} value={pl.key}>{pl.name}</option>
                ))}
              </select>
            </label>

            <label>
              Subscription Status
              <select
                value={sub.subscriptionStatus}
                onChange={(e) => setSub({ ...sub, subscriptionStatus: e.target.value as any })}
              >
                <option value="active">Active</option>
                <option value="trial">Trial (14 Days)</option>
                <option value="past_due">Past Due</option>
                <option value="cancelled">Cancelled</option>
                <option value="expired">Expired</option>
              </select>
            </label>

            <label>
              Initial Tenant Status (Separate from Subscription)
              <select value={sub.status} onChange={(e) => setSub({ ...sub, status: e.target.value as any })}>
                <option value="active">Active (Immediate Login)</option>
                <option value="pending">Pending Activation</option>
              </select>
            </label>

            {sub.subscriptionStatus === "trial" && (
              <label>
                Trial Length (Days)
                <input type="number" min={1} max={365} value={sub.trialDays} onChange={(e) => setSub({ ...sub, trialDays: Number(e.target.value) })} />
              </label>
            )}

            <label>
              Grace Period (Days, default 7)
              <input type="number" min={0} max={90} value={sub.gracePeriodDays} onChange={(e) => setSub({ ...sub, gracePeriodDays: Number(e.target.value) })} />
            </label>

            <label>
              Post-Grace Restricted Access Policy
              <select value={sub.restrictedAccessPolicy} onChange={(e) => setSub({ ...sub, restrictedAccessPolicy: e.target.value as any })}>
                <option value="warn_only">Warn Billing Leaders Only</option>
                <option value="read_only">Read-Only Mode (Preserve All Data)</option>
                <option value="suspended">Suspend Access (Preserve All Data)</option>
              </select>
            </label>

            <label>
              Subscription Expiry Date (Optional)
              <input type="date" value={sub.subscriptionEndsAt} onChange={(e) => setSub({ ...sub, subscriptionEndsAt: e.target.value })} />
            </label>
          </div>

          <div style={{ marginTop: "16px", padding: "12px 14px", borderRadius: "8px", background: "#f7f8fa", border: "1px solid var(--border)", fontSize: "12px" }}>
            <strong>Operational Access Summary:</strong>{" "}
            {sub.status === "pending"
              ? "Tenant is created in Pending Activation state — staff cannot log in until activated by a Super Admin."
              : sub.subscriptionStatus === "past_due"
                ? `Tenant starts Past Due with a ${sub.gracePeriodDays}-day grace period before '${sub.restrictedAccessPolicy}' policy applies. Tenant data is never deleted.`
                : sub.subscriptionStatus === "trial"
                  ? `Tenant starts on a ${sub.trialDays}-day trial with full access to selected modules.`
                  : "Tenant is immediately active with full access to its configured edition and modules."}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "22px", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
            <Button variant="secondary" onClick={() => setStep(3)}>
              <ArrowLeft size={14} /> Back to Edition Config
            </Button>
            <Button variant="primary" onClick={() => setStep(5)}>
              Continue to Initial Administrator <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 5 — Initial Business Administrator
         ============================================================ */}
      {step === 5 && (
        <div className="panel">
          <CardHead title="Step 5 · Create Initial Business Administrator" />
          <div style={{ padding: "10px 12px", marginBottom: "16px", borderRadius: "8px", background: "#f0f9ff", border: "1px solid #bae6fd", fontSize: "12px", color: "#0369a1" }}>
            <ShieldCheck size={14} style={{ display: "inline", marginRight: "6px" }} />
            This account receives the tenant <strong>Managing Director</strong> role scoped strictly to <strong>{biz.dealershipName || "this business"}</strong>. It does <strong>not</strong> receive Platform Super Admin privileges.
          </div>

          {fieldErrors.form && (
            <div style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "12px" }}>
              {fieldErrors.form}
            </div>
          )}

          <div className="form" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
            <label>
              Administrator Full Name *
              <input value={admin.directorName} onChange={(e) => setAdmin({ ...admin, directorName: e.target.value })} placeholder="e.g. Tariq Mahmood" />
              {fieldErrors.directorName && <small style={{ color: "var(--red)" }}>{fieldErrors.directorName}</small>}
            </label>

            <label>
              Administrator Login Email *
              <input type="email" value={admin.directorEmail} onChange={(e) => setAdmin({ ...admin, directorEmail: e.target.value })} placeholder="admin@business.example" />
              {fieldErrors.directorEmail && <small style={{ color: "var(--red)" }}>{fieldErrors.directorEmail}</small>}
            </label>

            <label>
              Initial Password *
              <input
                type="password"
                autoComplete="new-password"
                value={admin.directorPassword}
                onChange={(e) => setAdmin({ ...admin, directorPassword: e.target.value })}
                placeholder="Min 8 chars, mixed case & number"
              />
              {admin.directorPassword && (
                <small className="muted">
                  Strength: {passwordScore(admin.directorPassword) >= 4 ? "Strong" : passwordScore(admin.directorPassword) >= 3 ? "Good" : "Weak"}
                </small>
              )}
              {fieldErrors.directorPassword && <small style={{ color: "var(--red)" }}>{fieldErrors.directorPassword}</small>}
            </label>

            <label>
              Confirm Password *
              <input
                type="password"
                autoComplete="new-password"
                value={admin.confirmPassword}
                onChange={(e) => setAdmin({ ...admin, confirmPassword: e.target.value })}
                placeholder="Re-enter password"
              />
              {fieldErrors.confirmPassword && <small style={{ color: "var(--red)" }}>{fieldErrors.confirmPassword}</small>}
            </label>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "22px", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
            <Button variant="secondary" onClick={() => setStep(4)}>
              <ArrowLeft size={14} /> Back to Subscription
            </Button>
            <Button variant="primary" onClick={validateStep5AndContinue} disabled={validating}>
              {validating ? "Checking Email..." : "Continue to Review & Confirm"} <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* ============================================================
          STEP 6 — Review & Confirm
         ============================================================ */}
      {step === 6 && selectedEdition && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "18px", marginBottom: "18px" }}>
            <div className="panel" style={{ padding: "20px" }}>
              <CardHead title="1. Business Information">
                <Button variant="ghost" onClick={() => setStep(1)}><Pencil size={13} /> Edit</Button>
              </CardHead>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div><strong>Name:</strong> {biz.dealershipName}</div>
                <div><strong>Code:</strong> <code>{biz.dealershipCode}</code></div>
                <div><strong>Type:</strong> {BUSINESS_TYPES.find((b) => b.value === biz.businessType)?.label}</div>
                <div><strong>Location:</strong> {biz.city}, {biz.country}</div>
                <div><strong>Contact:</strong> {biz.email} · {biz.phone}</div>
                {biz.address && <div><strong>Address:</strong> {biz.address}</div>}
              </div>
            </div>

            <div className="panel" style={{ padding: "20px" }}>
              <CardHead title="2. Product Edition & Modules">
                <Button variant="ghost" onClick={() => setStep(2)}><Pencil size={13} /> Edit</Button>
              </CardHead>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div><strong>Edition:</strong> {selectedEdition.name}</div>
                <div><strong>Enabled Modules:</strong> {effectiveState.modules.filter((m) => m.effectiveEnabled).length}</div>
                <div><strong>Active Features:</strong> {effectiveState.counts.enabledFeatures}</div>
                <div><strong>Super Admin Overrides:</strong> {Object.keys(moduleOverrides).length}</div>
              </div>
            </div>

            <div className="panel" style={{ padding: "20px" }}>
              <CardHead title="3. Effective Workspace Preview">
                <Button variant="ghost" onClick={() => setStep(3)}><Pencil size={13} /> Edit</Button>
              </CardHead>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div><strong>Navigation Groups:</strong> {groupedSidebarPreview.map(([g]) => g).join(", ")}</div>
                <div><strong>Visible Pages:</strong> {effectiveState.pages.filter((p) => p.effectiveVisible).length}</div>
                <div><strong>Dependency Status:</strong> <Badge>{effectiveState.dependencyErrors.length === 0 ? "Active" : "Cancelled"}</Badge></div>
              </div>
            </div>

            <div className="panel" style={{ padding: "20px" }}>
              <CardHead title="4. Subscription & Access">
                <Button variant="ghost" onClick={() => setStep(4)}><Pencil size={13} /> Edit</Button>
              </CardHead>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div><strong>Plan:</strong> {sub.subscriptionPlan}</div>
                <div><strong>Subscription Status:</strong> <Badge>{sub.subscriptionStatus}</Badge></div>
                <div><strong>Initial Tenant Status:</strong> <Badge>{sub.status}</Badge></div>
                <div><strong>Grace Period:</strong> {sub.gracePeriodDays} days ({sub.restrictedAccessPolicy})</div>
              </div>
            </div>

            <div className="panel" style={{ padding: "20px" }}>
              <CardHead title="5. Initial Business Administrator">
                <Button variant="ghost" onClick={() => setStep(5)}><Pencil size={13} /> Edit</Button>
              </CardHead>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div><strong>Full Name:</strong> {admin.directorName}</div>
                <div><strong>Login Email:</strong> {admin.directorEmail}</div>
                <div><strong>Assigned Role:</strong> Managing Director (Tenant Scoped)</div>
                <div className="muted">Password securely hashed on creation (never displayed).</div>
              </div>
            </div>
          </div>

          <div className="panel" style={{ padding: "20px" }}>
            {submitError && (
              <div style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "12px" }}>
                {submitError}
              </div>
            )}

            <label style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "13px", fontWeight: 500, cursor: "pointer", marginBottom: "16px" }}>
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I confirm this action will create the business account <strong>{biz.dealershipName} ({biz.dealershipCode})</strong>, provision its default workshop & RBAC roles, and create its initial administrator.
            </label>

            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
              <Button variant="secondary" onClick={() => setStep(5)}>
                <ArrowLeft size={14} /> Back to Administrator
              </Button>
              <Button variant="primary" onClick={handleFinalCreate} disabled={submitting || !confirmed}>
                <Building2 size={14} /> {submitting ? "Creating Business Account..." : "Create Business Account"}
              </Button>
            </div>
          </div>
        </>
      )}

      {/* ============================================================
          STEP 7 — Business Created Success
         ============================================================ */}
      {step === 7 && createdResult && (
        <div className="panel" style={{ maxWidth: "720px", margin: "0 auto", padding: "28px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
            <CheckCircle2 size={32} color="#16a34a" />
            <div>
              <h2 style={{ margin: 0, fontSize: "20px" }}>Business Account Created Successfully</h2>
              <p className="muted" style={{ margin: "2px 0 0", fontSize: "12px" }}>
                Provisioned atomically in PostgreSQL with default workshop, departments, RBAC roles, and audit record.
              </p>
            </div>
          </div>

          {createdResult.tenant?.status === "pending" && (
            <div style={{ padding: "10px 12px", marginBottom: "14px", borderRadius: "8px", background: "#fffbeb", border: "1px solid #fde68a", fontSize: "12px", color: "#92400e" }}>
              <strong>Pending Activation:</strong> This business has not yet been activated. Activate it from Business Details when ready for staff login.
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", padding: "14px", borderRadius: "10px", background: "#f7f8fa", fontSize: "12px", marginBottom: "20px" }}>
            <div><strong>Business Name:</strong> {createdResult.tenant?.name}</div>
            <div><strong>Business Code:</strong> <code>{createdResult.tenant?.code}</code></div>
            <div><strong>Assigned Edition:</strong> {createdResult.edition?.name}</div>
            <div><strong>Tenant Status:</strong> <Badge>{createdResult.tenant?.status}</Badge></div>
            <div><strong>Subscription Status:</strong> <Badge>{createdResult.tenant?.subscription_status}</Badge></div>
            <div><strong>Initial Admin Email:</strong> {createdResult.director?.email}</div>
            <div><strong>Account ID:</strong> <code style={{ fontSize: "11px" }}>{createdResult.tenant?.id}</code></div>
            <div><strong>Created At:</strong> {createdResult.tenant?.created_at ? new Date(createdResult.tenant.created_at).toLocaleString("en-GB") : new Date().toLocaleString("en-GB")}</div>
          </div>

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <Button variant="primary" onClick={() => navigate(`/platform/businesses/${createdResult.tenant?.id}`)}>
              View Business Details
            </Button>
            <Button variant="secondary" onClick={() => navigate("/platform/businesses")}>
              Go to Businesses
            </Button>
            <Button variant="ghost" onClick={resetWizardForAnother}>
              Onboard Another Business
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
