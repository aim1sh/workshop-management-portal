import React, { useEffect, useState } from "react"
import {
  Building2,
  Plus,
  Users,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  Search,
  MapPin,
  Settings2,
  Layers,
  History,
  PauseCircle,
  PlayCircle,
  Archive,
  Clock,
  X,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"

interface EditionModuleItem {
  module_id: string
  key: string
  name: string
  category: string
  is_core: boolean
  is_implemented: boolean
  availability: "included" | "optional" | "unavailable"
  default_enabled: boolean
}

interface EditionItem {
  id: string
  key: string
  name: string
  description: string
  is_system: boolean
  included_module_count: number
  optional_module_count: number
  business_count: number
  modules: EditionModuleItem[]
}

interface ModuleDetail {
  id: string
  key: string
  name: string
  description: string
  category: string
  dependsOn: string[]
  isCore: boolean
  isImplemented: boolean
  availability: "included" | "optional" | "unavailable"
  defaultEnabled: boolean
  overrideEnabled: boolean | null
  explicitGrant: boolean
  effectiveEnabled: boolean
}

interface TenantSubscription {
  subscriptionStatus: "trial" | "active" | "past_due" | "cancelled" | "expired"
  isPastDue: boolean
  gracePeriodDays: number
  graceExpiresAt: string | null
  isInGracePeriod: boolean
  isGraceExpired: boolean
  daysRemainingInGrace: number
  restrictedAccessPolicy: "warn_only" | "read_only" | "suspended"
  effectiveAccessMode: string
  warningMessage: string | null
}

interface TenantItem {
  id: string
  name: string
  code: string
  city: string
  address: string
  phone: string
  email: string
  ntn?: string
  strn?: string
  status: "active" | "suspended" | "pending" | "archived"
  edition_key: string
  edition_name: string
  subscription_status: "trial" | "active" | "past_due" | "cancelled" | "expired"
  grace_period_days: number
  restricted_access_policy: "warn_only" | "read_only" | "suspended"
  user_limit_override?: number | null
  suspension_reason?: string | null
  config_notes?: string | null
  subscription?: TenantSubscription
  enabledModuleCount?: number
  created_at: string
  workshop_count: string | number
  user_count: string | number
  workshops?: Array<{ id: string; name: string; city: string }>
}

interface PlatformOverview {
  totalDealerships: number
  activeDealerships: number
  suspendedDealerships: number
  pendingDealerships: number
  archivedDealerships: number
  pastDueSubscriptions: number
  trialSubscriptions: number
  businessesByEdition: Array<{ key: string; name: string; count: number }>
  totalWorkshops: number
  totalActiveUsers: number
  totalActiveWorkOrders: number
}

interface AuditEntry {
  id: string
  action: string
  entity_type: string
  before_state: any
  details: any
  actor_name?: string
  actor_email?: string
  created_at: string
}

const STATUS_BADGE: Record<string, { bg: string; border: string; text: string; label: string }> = {
  active: { bg: "#f0fdf4", border: "#bbf7d0", text: "#166534", label: "Active" },
  suspended: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", label: "Suspended" },
  pending: { bg: "#fffbeb", border: "#fde68a", text: "#92400e", label: "Pending" },
  archived: { bg: "#f3f4f6", border: "#d1d5db", text: "#4b5563", label: "Archived" },
}

const SUB_BADGE: Record<string, { bg: string; border: string; text: string; label: string }> = {
  active: { bg: "#eff6ff", border: "#bfdbfe", text: "#1d4ed8", label: "Active" },
  trial: { bg: "#f5f3ff", border: "#ddd6fe", text: "#6d28d9", label: "Trial" },
  past_due: { bg: "#fffbeb", border: "#fde68a", text: "#b45309", label: "Past Due" },
  cancelled: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", label: "Cancelled" },
  expired: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", label: "Expired" },
}

function Badge({ styleDef, suffix }: { styleDef: { bg: string; border: string; text: string; label: string }; suffix?: string }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        padding: "2px 8px",
        fontSize: "11px",
        fontWeight: 600,
        borderRadius: "999px",
        background: styleDef.bg,
        border: `1px solid ${styleDef.border}`,
        color: styleDef.text,
        whiteSpace: "nowrap",
      }}
    >
      {styleDef.label}
      {suffix ? ` · ${suffix}` : ""}
    </span>
  )
}

interface FeatureDetail {
  id: string
  moduleKey: string
  key: string
  name: string
  description: string
  isOptional: boolean
  availability: "included" | "optional" | "unavailable"
  effectiveEnabled: boolean
  explicitGrant: boolean
  dependsOnModules: string[]
  dependsOnFeatures: string[]
}

interface PageConfigDetail {
  id: string
  key: string
  moduleKey: string
  routePath: string
  label: string
  defaultLabel: string
  group: string
  defaultGroup: string
  order: number
  defaultOrder: number
  configuredVisible: boolean
  effectiveVisible: boolean
}

interface RegistryData {
  modules: Array<{ id: string; key: string; name: string; description: string; category: string; depends_on: string[]; is_core: boolean; is_implemented: boolean }>
  features: Array<{ id: string; module_key: string; module_name: string; key: string; name: string; description: string; is_optional: boolean }>
  featureDependencies: Array<{ id: string; feature_key: string; depends_on_feature_key?: string; depends_on_module_key?: string }>
  pages: Array<{ id: string; key: string; module_key: string; default_label: string; default_group: string; route_path: string; default_order: number }>
}

export function PlatformAdminPage() {
  const [consoleTab, setConsoleTab] = useState<"businesses" | "editions" | "registry">("businesses")
  const [registry, setRegistry] = useState<RegistryData | null>(null)
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [templateForm, setTemplateForm] = useState({
    key: "",
    name: "",
    description: "",
    baseEditionKey: "workshop",
  })
  const [overview, setOverview] = useState<PlatformOverview | null>(null)
  const [tenants, setTenants] = useState<TenantItem[]>([])
  const [editions, setEditions] = useState<EditionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showOnboardModal, setShowOnboardModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  // Filters
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [editionFilter, setEditionFilter] = useState("all")
  const [subFilter, setSubFilter] = useState("all")

  // Onboarding form
  const [formData, setFormData] = useState({
    dealershipName: "",
    dealershipCode: "",
    city: "Lahore",
    address: "",
    phone: "",
    email: "",
    directorName: "",
    directorEmail: "",
    directorPassword: "DemoPassword123!",
    editionKey: "workshop" as "workshop" | "erp" | "dealer" | "custom",
    status: "active" as "active" | "pending",
    subscriptionStatus: "active" as "active" | "trial",
    gracePeriodDays: 7,
    restrictedAccessPolicy: "warn_only" as "warn_only" | "read_only" | "suspended",
    enabledModules: [] as string[],
  })

  // Manage Tenant Modal state
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<"profile" | "modules" | "pages" | "lifecycle" | "audit">("profile")
  const [tenantDetail, setTenantDetail] = useState<TenantItem | null>(null)
  const [moduleDetails, setModuleDetails] = useState<ModuleDetail[]>([])
  const [featureDetails, setFeatureDetails] = useState<FeatureDetail[]>([])
  const [pageConfigs, setPageConfigs] = useState<PageConfigDetail[]>([])
  const [tenantAudit, setTenantAudit] = useState<AuditEntry[]>([])
  const [savingDetail, setSavingDetail] = useState(false)

  const [editProfile, setEditProfile] = useState({
    name: "",
    city: "",
    address: "",
    phone: "",
    email: "",
    ntn: "",
    strn: "",
    subscriptionStatus: "active" as TenantItem["subscription_status"],
    gracePeriodDays: 7,
    restrictedAccessPolicy: "warn_only" as TenantItem["restricted_access_policy"],
    userLimitOverride: "" as string,
    configNotes: "",
  })
  const [pendingEditionKey, setPendingEditionKey] = useState("workshop")
  const [suspendReason, setSuspendReason] = useState("")
  const [reactivateSub, setReactivateSub] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    setError("")
    try {
      const [overRes, tenRes, edRes, regRes] = await Promise.all([
        fetchBackendApi<PlatformOverview>("platform/overview"),
        fetchBackendApi<{ items: TenantItem[] }>("platform/tenants"),
        fetchBackendApi<{ items: EditionItem[] }>("platform/editions"),
        fetchBackendApi<RegistryData>("platform/registry"),
      ])
      if (overRes) setOverview(overRes)
      if (tenRes?.items) setTenants(tenRes.items)
      if (edRes?.items) setEditions(edRes.items)
      if (regRes) setRegistry(regRes)
    } catch (err: any) {
      setError(err.message || "Failed to load platform data")
    } finally {
      setLoading(false)
    }
  }

  async function openTenantManager(id: string, tab: "profile" | "modules" | "pages" | "lifecycle" | "audit" = "profile") {
    setSelectedTenantId(id)
    setActiveTab(tab)
    setDetailLoading(true)
    setError("")
    try {
      const res = await fetchBackendApi<{
        tenant: TenantItem
        capabilities: {
          moduleDetails: ModuleDetail[]
          featureDetails?: FeatureDetail[]
          pageConfigs?: PageConfigDetail[]
          tenant: { edition: { key: string } }
        }
        auditTrail: AuditEntry[]
      }>(`platform/tenants/${id}`)
      if (res?.tenant) {
        setTenantDetail(res.tenant)
        setEditProfile({
          name: res.tenant.name || "",
          city: res.tenant.city || "",
          address: res.tenant.address || "",
          phone: res.tenant.phone || "",
          email: res.tenant.email || "",
          ntn: res.tenant.ntn || "",
          strn: res.tenant.strn || "",
          subscriptionStatus: res.tenant.subscription_status || "active",
          gracePeriodDays: res.tenant.grace_period_days ?? 7,
          restrictedAccessPolicy: res.tenant.restricted_access_policy || "warn_only",
          userLimitOverride: res.tenant.user_limit_override ? String(res.tenant.user_limit_override) : "",
          configNotes: res.tenant.config_notes || "",
        })
        setPendingEditionKey(res.capabilities?.tenant?.edition?.key || res.tenant.edition_key || "workshop")
        setModuleDetails(res.capabilities?.moduleDetails || [])
        setFeatureDetails(res.capabilities?.featureDetails || [])
        setPageConfigs(res.capabilities?.pageConfigs || [])
        setTenantAudit(res.auditTrail || [])
      }
    } catch (err: any) {
      setError(err.message || "Failed to load tenant configuration")
    } finally {
      setDetailLoading(false)
    }
  }

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    setSuccess("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>("platform/tenants", {
        method: "POST",
        body: JSON.stringify(formData),
      })
      if (res?.success) {
        setSuccess(res.message || "Tenant onboarded successfully!")
        setShowOnboardModal(false)
        setFormData({
          dealershipName: "",
          dealershipCode: "",
          city: "Lahore",
          address: "",
          phone: "",
          email: "",
          directorName: "",
          directorEmail: "",
          directorPassword: "DemoPassword123!",
          editionKey: "workshop",
          status: "active",
          subscriptionStatus: "active",
          gracePeriodDays: 7,
          restrictedAccessPolicy: "warn_only",
          enabledModules: [],
        })
        loadData()
      }
    } catch (err: any) {
      setError(err.message || "Failed to onboard tenant")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const payload = {
        name: editProfile.name,
        city: editProfile.city,
        address: editProfile.address,
        phone: editProfile.phone,
        email: editProfile.email,
        ntn: editProfile.ntn,
        strn: editProfile.strn,
        subscriptionStatus: editProfile.subscriptionStatus,
        gracePeriodDays: Number(editProfile.gracePeriodDays),
        restrictedAccessPolicy: editProfile.restrictedAccessPolicy,
        userLimitOverride: editProfile.userLimitOverride ? Number(editProfile.userLimitOverride) : null,
        configNotes: editProfile.configNotes || null,
      }
      const res = await fetchBackendApi<{ success: boolean; message: string }>(`platform/tenants/${selectedTenantId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      })
      setSuccess(res?.message || "Business configuration updated.")
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "profile")])
    } catch (err: any) {
      setError(err.message || "Failed to update business settings")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleExtendGrace(days = 7) {
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/extend-grace`,
        { method: "POST", body: JSON.stringify({ extraDays: days }) }
      )
      setSuccess(res?.message || `Grace period extended by ${days} days.`)
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "profile")])
    } catch (err: any) {
      setError(err.message || "Failed to extend grace period")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleChangeEdition() {
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/edition`,
        { method: "PUT", body: JSON.stringify({ editionKey: pendingEditionKey }) }
      )
      setSuccess(res?.message || "Edition updated.")
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "modules")])
    } catch (err: any) {
      setError(err.message || "Failed to update edition")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleToggleModule(
    mod: ModuleDetail,
    nextEnabled: boolean,
    explicitGrant = mod.explicitGrant,
    options: { enableWithDependencies?: boolean; cascadeDisable?: boolean } = {}
  ) {
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/capabilities`,
        {
          method: "PUT",
          body: JSON.stringify({
            moduleOverrides: [
              {
                moduleKey: mod.key,
                isEnabled: nextEnabled,
                explicitGrant: mod.availability === "unavailable" && nextEnabled ? true : explicitGrant,
                reason: `Configured in Super Admin Console (${nextEnabled ? "enabled" : "disabled"})`,
              },
            ],
            enableWithDependencies: Boolean(options.enableWithDependencies),
            cascadeDisable: Boolean(options.cascadeDisable),
          }),
        }
      )
      setSuccess(res?.message || `Module '${mod.name}' updated.`)
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "modules")])
    } catch (err: any) {
      setError(err.message || "Failed to update module configuration")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleToggleFeature(
    feat: FeatureDetail,
    nextEnabled: boolean,
    options: { enableWithDependencies?: boolean; cascadeDisable?: boolean } = {}
  ) {
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/capabilities`,
        {
          method: "PUT",
          body: JSON.stringify({
            featureOverrides: [
              {
                featureKey: feat.key,
                isEnabled: nextEnabled,
                explicitGrant: feat.availability === "unavailable" && nextEnabled ? true : feat.explicitGrant,
                reason: `Feature ${nextEnabled ? "enabled" : "disabled"} in Super Admin Console`,
              },
            ],
            enableWithDependencies: Boolean(options.enableWithDependencies),
            cascadeDisable: Boolean(options.cascadeDisable),
          }),
        }
      )
      setSuccess(res?.message || `Feature '${feat.name}' updated.`)
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "modules")])
    } catch (err: any) {
      setError(err.message || "Failed to update feature configuration")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleSavePages() {
    if (!selectedTenantId) return
    setSavingDetail(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/pages`,
        {
          method: "PUT",
          body: JSON.stringify({
            pages: pageConfigs.map((p) => ({
              pageKey: p.key,
              customLabel: p.label !== p.defaultLabel ? p.label : null,
              customGroup: p.group !== p.defaultGroup ? p.group : null,
              sortOrder: p.order !== p.defaultOrder ? Number(p.order) : null,
              isVisible: p.configuredVisible,
            })),
          }),
        }
      )
      setSuccess(res?.message || "Page configuration saved.")
      await openTenantManager(selectedTenantId, "pages")
    } catch (err: any) {
      setError(err.message || "Failed to save page configuration")
    } finally {
      setSavingDetail(false)
    }
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    try {
      const res = await fetchBackendApi<{ success: boolean }>("platform/editions", {
        method: "POST",
        body: JSON.stringify(templateForm),
      })
      if (res?.success) {
        setSuccess(`Custom edition template '${templateForm.name}' created.`)
        setShowTemplateModal(false)
        setTemplateForm({ key: "", name: "", description: "", baseEditionKey: "workshop" })
        loadData()
      }
    } catch (err: any) {
      setError(err.message || "Failed to create custom edition template")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLifecycleAction(action: "suspend" | "reactivate" | "archive") {
    if (!selectedTenantId) return
    if (action === "suspend" && !suspendReason.trim()) {
      setError("Please enter a suspension reason before suspending a business.")
      return
    }
    setSavingDetail(true)
    setError("")
    try {
      const body =
        action === "suspend"
          ? { reason: suspendReason.trim() }
          : action === "reactivate"
            ? { activateSubscription: reactivateSub }
            : {}
      const res = await fetchBackendApi<{ success: boolean; message: string }>(
        `platform/tenants/${selectedTenantId}/${action}`,
        { method: "POST", body: JSON.stringify(body) }
      )
      setSuccess(res?.message || `Business ${action} completed.`)
      setSuspendReason("")
      await Promise.all([loadData(), openTenantManager(selectedTenantId, "lifecycle")])
    } catch (err: any) {
      setError(err.message || `Failed to ${action} business`)
    } finally {
      setSavingDetail(false)
    }
  }

  const filteredTenants = tenants.filter((t) => {
    const matchesSearch =
      !search.trim() ||
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase()) ||
      t.city.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === "all" || t.status === statusFilter
    const matchesEdition = editionFilter === "all" || t.edition_key === editionFilter
    const matchesSub = subFilter === "all" || t.subscription_status === subFilter
    return matchesSearch && matchesStatus && matchesEdition && matchesSub
  })

  const selectedEditionTemplate = editions.find((ed) => ed.key === formData.editionKey)

  return (
    <div style={{ padding: "24px", maxWidth: "1320px", margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                background: "#eff6ff",
                color: "#2563eb",
                padding: "2px 8px",
                borderRadius: "4px",
                border: "1px solid #bfdbfe",
              }}
            >
              Platform Governance
            </span>
            <span style={{ fontSize: "12px", color: "#6b7280" }}>AutoCare ERP Super Admin Console</span>
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, color: "#111827", margin: "6px 0 0 0" }}>
            Tenant Lifecycle, Editions & Module Configuration
          </h1>
        </div>

        <button
          onClick={() => {
            setError("")
            setSuccess("")
            setShowOnboardModal(true)
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            background: "var(--brand, #ee703d)",
            color: "#fff",
            fontWeight: 600,
            fontSize: "13px",
            padding: "9px 16px",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
            boxShadow: "0 1px 2px 0 rgba(0,0,0,0.05)",
          }}
        >
          <Plus size={16} />
          Onboard New Business
        </button>
      </div>

      {/* Super Admin Console Section Tabs */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "18px", borderBottom: "1px solid #e5e7eb", paddingBottom: "10px" }}>
        {[
          { key: "businesses", label: "Business Management" },
          { key: "editions", label: "Editions & Templates" },
          { key: "registry", label: "Module & Feature Registry" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setConsoleTab(tab.key as any)}
            style={{
              padding: "7px 14px",
              fontSize: "13px",
              fontWeight: consoleTab === tab.key ? 700 : 500,
              borderRadius: "8px",
              border: "1px solid",
              borderColor: consoleTab === tab.key ? "#ee703d" : "#e5e7eb",
              background: consoleTab === tab.key ? "#fff7ed" : "#fff",
              color: consoleTab === tab.key ? "#c2410c" : "#374151",
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {success && (
        <div
          style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            color: "#166534",
            fontSize: "13px",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <CheckCircle2 size={16} />
            {success}
          </span>
          <button onClick={() => setSuccess("")} style={{ background: "none", border: "none", cursor: "pointer", color: "#166534" }}>
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            color: "#991b1b",
            fontSize: "13px",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldAlert size={16} />
            {error}
          </span>
          <button onClick={() => setError("")} style={{ background: "none", border: "none", cursor: "pointer", color: "#991b1b" }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: "14px",
          marginBottom: "20px",
        }}
      >
        <div style={{ background: "#fff", borderRadius: "10px", border: "1px solid #e5e7eb", padding: "16px 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Total Businesses</span>
            <Building2 size={18} style={{ color: "#3b82f6" }} />
          </div>
          <div style={{ fontSize: "26px", fontWeight: 700, color: "#111827", marginTop: "6px" }}>
            {overview ? overview.totalDealerships : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#16a34a", fontWeight: 500 }}>
            {overview ? `${overview.activeDealerships} active · ${overview.suspendedDealerships} suspended` : "Loading..."}
          </span>
        </div>

        <div style={{ background: "#fff", borderRadius: "10px", border: "1px solid #e5e7eb", padding: "16px 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Subscriptions</span>
            <Clock size={18} style={{ color: "#d97706" }} />
          </div>
          <div style={{ fontSize: "26px", fontWeight: 700, color: "#111827", marginTop: "6px" }}>
            {overview ? overview.pastDueSubscriptions : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#6b7280" }}>
            Past-due ({overview?.trialSubscriptions ?? 0} in trial)
          </span>
        </div>

        <div style={{ background: "#fff", borderRadius: "10px", border: "1px solid #e5e7eb", padding: "16px 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Workshops & Users</span>
            <Users size={18} style={{ color: "#10b981" }} />
          </div>
          <div style={{ fontSize: "26px", fontWeight: 700, color: "#111827", marginTop: "6px" }}>
            {overview ? overview.totalActiveUsers : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#6b7280" }}>
            Across {overview?.totalWorkshops ?? 0} workshop branches
          </span>
        </div>

        <div style={{ background: "#fff", borderRadius: "10px", border: "1px solid #e5e7eb", padding: "16px 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Edition Distribution</span>
            <Layers size={18} style={{ color: "#8b5cf6" }} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
            {(overview?.businessesByEdition || []).map((ed) => (
              <span
                key={ed.key}
                style={{
                  fontSize: "11px",
                  padding: "3px 8px",
                  borderRadius: "6px",
                  background: "#f3f4f6",
                  color: "#374151",
                  fontWeight: 600,
                }}
              >
                {ed.name.replace("AutoCare ", "")}: {ed.count}
              </span>
            ))}
          </div>
        </div>
      </div>

      {consoleTab === "editions" && (
        <div style={{ display: "grid", gap: "16px", marginBottom: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>Product Editions & Custom Templates</h2>
              <p style={{ fontSize: "12px", color: "#6b7280", margin: "2px 0 0" }}>
                Default editions (Dealer, Workshop, ERP, Custom) and reusable templates.
              </p>
            </div>
            <button
              onClick={() => setShowTemplateModal(true)}
              style={{ padding: "8px 14px", fontSize: "12px", fontWeight: 600, background: "#111827", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}
            >
              + Create Custom Template
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "14px" }}>
            {editions.map((ed) => (
              <div key={ed.id} style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                  <strong style={{ fontSize: "15px", color: "#111827" }}>{ed.name}</strong>
                  <span style={{ fontSize: "11px", fontFamily: "monospace", background: "#f3f4f6", padding: "2px 6px", borderRadius: "4px" }}>
                    {ed.key}
                  </span>
                </div>
                <p style={{ fontSize: "12px", color: "#6b7280", margin: "0 0 12px", minHeight: "34px" }}>{ed.description}</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "11px", color: "#374151" }}>
                  <span style={{ background: "#f0fdf4", color: "#166534", padding: "2px 8px", borderRadius: "999px", fontWeight: 600 }}>
                    {ed.included_module_count} Included
                  </span>
                  <span style={{ background: "#fffbeb", color: "#92400e", padding: "2px 8px", borderRadius: "999px", fontWeight: 600 }}>
                    {ed.optional_module_count} Optional
                  </span>
                  <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "2px 8px", borderRadius: "999px", fontWeight: 600 }}>
                    {ed.business_count} Businesses
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {consoleTab === "registry" && registry && (
        <div style={{ background: "#fff", borderRadius: "12px", border: "1px solid #e5e7eb", overflow: "hidden", marginBottom: "24px" }}>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #e5e7eb" }}>
            <h2 style={{ fontSize: "15px", fontWeight: 700, margin: 0 }}>
              Canonical Module & Feature Registry ({registry.modules.length} Modules · {registry.features.length} Features · {registry.pages.length} Pages)
            </h2>
          </div>
          <div style={{ maxHeight: "560px", overflowY: "auto" }}>
            {registry.modules.map((m) => {
              const feats = registry.features.filter((f) => f.module_key === m.key)
              return (
                <div key={m.key} style={{ padding: "12px 18px", borderBottom: "1px solid #f3f4f6" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "13px", color: "#111827" }}>{m.name}</strong>
                    <span style={{ fontSize: "11px", fontFamily: "monospace", color: "#6b7280" }}>{m.key}</span>
                    <span style={{ fontSize: "10px", textTransform: "uppercase", padding: "1px 6px", borderRadius: "4px", background: "#f3f4f6" }}>{m.category}</span>
                    {m.depends_on?.length > 0 && (
                      <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "4px", background: "#eff6ff", color: "#1d4ed8" }}>
                        Requires: {m.depends_on.join(", ")}
                      </span>
                    )}
                  </div>
                  {feats.length > 0 && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px" }}>
                      {feats.map((f) => {
                        const deps = registry.featureDependencies.filter((d) => d.feature_key === f.key)
                        return (
                          <span key={f.key} style={{ fontSize: "11px", padding: "3px 8px", borderRadius: "6px", background: "#f9fafb", border: "1px solid #e5e7eb" }}>
                            {f.name}
                            {deps.length > 0 ? ` (→ ${deps.map((d) => d.depends_on_feature_key || d.depends_on_module_key).join(", ")})` : ""}
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Tenants Table */}
      {consoleTab === "businesses" && (
      <div style={{ background: "#fff", borderRadius: "12px", border: "1px solid #e5e7eb", overflow: "hidden" }}>
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid #e5e7eb",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <h2 style={{ fontSize: "15px", fontWeight: 700, color: "#111827", margin: 0 }}>
            Registered Business Tenants ({filteredTenants.length})
          </h2>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: "10px", top: "9px", color: "#9ca3af" }} />
              <input
                type="text"
                placeholder="Search name, code, city..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  padding: "6px 10px 6px 30px",
                  fontSize: "12px",
                  border: "1px solid #d1d5db",
                  borderRadius: "6px",
                  outline: "none",
                  width: "210px",
                }}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="pending">Pending</option>
              <option value="archived">Archived</option>
            </select>

            <select
              value={editionFilter}
              onChange={(e) => setEditionFilter(e.target.value)}
              style={{ padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }}
            >
              <option value="all">All Editions</option>
              {editions.map((ed) => (
                <option key={ed.key} value={ed.key}>{ed.name}</option>
              ))}
            </select>

            <select
              value={subFilter}
              onChange={(e) => setSubFilter(e.target.value)}
              style={{ padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }}
            >
              <option value="all">All Subscriptions</option>
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="past_due">Past Due</option>
              <option value="cancelled">Cancelled</option>
              <option value="expired">Expired</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "48px", textAlign: "center", color: "#6b7280" }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: "0 auto 8px", color: "#ee703d" }} />
            <p style={{ fontSize: "13px" }}>Loading tenant network...</p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Business</th>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Edition</th>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Business Status</th>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Subscription</th>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Modules / Users</th>
                  <th style={{ padding: "11px 16px", fontSize: "11px", fontWeight: 600, color: "#4b5563", textTransform: "uppercase" }}>Actions</th>
                </tr>
              </thead>
              <tbody style={{ fontSize: "13px" }}>
                {filteredTenants.map((tenant) => {
                  const st = STATUS_BADGE[tenant.status] || STATUS_BADGE.active
                  const sb = SUB_BADGE[tenant.subscription_status] || SUB_BADGE.active
                  const graceSuffix = tenant.subscription?.isPastDue
                    ? tenant.subscription.isInGracePeriod
                      ? `${tenant.subscription.daysRemainingInGrace}d grace`
                      : "Grace expired"
                    : undefined

                  return (
                    <tr key={tenant.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ fontWeight: 600, color: "#111827" }}>{tenant.name}</div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "3px", fontSize: "11px", color: "#6b7280" }}>
                          <span style={{ fontFamily: "monospace", background: "#f3f4f6", padding: "1px 5px", borderRadius: "4px", fontWeight: 700 }}>
                            {tenant.code}
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                            <MapPin size={11} /> {tenant.city || "—"}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontSize: "12px",
                            fontWeight: 600,
                            color: "#1f2937",
                            background: "#f3f4f6",
                            padding: "4px 9px",
                            borderRadius: "6px",
                          }}
                        >
                          <Layers size={12} />
                          {tenant.edition_name || "AutoCare Workshop"}
                        </span>
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <Badge styleDef={st} />
                        {tenant.status === "suspended" && tenant.suspension_reason && (
                          <div style={{ fontSize: "11px", color: "#991b1b", marginTop: "4px", maxWidth: "200px" }}>
                            {tenant.suspension_reason}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <Badge styleDef={sb} suffix={graceSuffix} />
                      </td>
                      <td style={{ padding: "14px 16px", color: "#4b5563", fontSize: "12px" }}>
                        <div><strong>{tenant.enabledModuleCount ?? "—"}</strong> modules enabled</div>
                        <div style={{ color: "#6b7280", fontSize: "11px" }}>
                          {tenant.user_count} active user(s) · {tenant.workshop_count} branch
                        </div>
                      </td>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            onClick={() => openTenantManager(tenant.id, "profile")}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              padding: "6px 10px",
                              fontSize: "12px",
                              fontWeight: 600,
                              background: "#fff",
                              border: "1px solid #d1d5db",
                              borderRadius: "6px",
                              cursor: "pointer",
                              color: "#111827",
                            }}
                          >
                            <Settings2 size={13} />
                            Manage
                          </button>
                          <button
                            onClick={() => openTenantManager(tenant.id, "modules")}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              padding: "6px 10px",
                              fontSize: "12px",
                              fontWeight: 500,
                              background: "#f9fafb",
                              border: "1px solid #e5e7eb",
                              borderRadius: "6px",
                              cursor: "pointer",
                              color: "#374151",
                            }}
                          >
                            <Layers size={13} />
                            Modules
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Create Custom Edition Template Modal */}
      {showTemplateModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
          <div style={{ background: "#fff", borderRadius: "12px", width: "100%", maxWidth: "460px", padding: "20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h3 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>Create Custom Edition Template</h3>
              <button onClick={() => setShowTemplateModal(false)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateTemplate} style={{ display: "grid", gap: "10px" }}>
              <input type="text" required placeholder="Template Key (e.g. workshop_plus)" value={templateForm.key} onChange={(e) => setTemplateForm({ ...templateForm, key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })} style={{ padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px", fontFamily: "monospace" }} />
              <input type="text" required placeholder="Template Name (e.g. Workshop Plus)" value={templateForm.name} onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })} style={{ padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
              <select value={templateForm.baseEditionKey} onChange={(e) => setTemplateForm({ ...templateForm, baseEditionKey: e.target.value })} style={{ padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}>
                <option value="workshop">Clone from AutoCare Workshop</option>
                <option value="dealer">Clone from AutoCare Dealer</option>
                <option value="erp">Clone from AutoCare ERP</option>
                <option value="custom">Start from Custom Edition</option>
              </select>
              <textarea rows={2} placeholder="Description..." value={templateForm.description} onChange={(e) => setTemplateForm({ ...templateForm, description: e.target.value })} style={{ padding: "8px 10px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "6px" }}>
                <button type="button" onClick={() => setShowTemplateModal(false)} style={{ padding: "7px 12px", border: "1px solid #d1d5db", borderRadius: "6px", background: "#fff", cursor: "pointer" }}>Cancel</button>
                <button type="submit" disabled={submitting} style={{ padding: "7px 14px", border: "none", borderRadius: "6px", background: "#ee703d", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
                  {submitting ? "Creating..." : "Create Template"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Onboard New Business Modal */}
      {showOnboardModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "12px",
              width: "100%",
              maxWidth: "600px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
            }}
          >
            <div style={{ padding: "18px 22px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: "17px", fontWeight: 700, color: "#111827", margin: 0 }}>
                  Onboard New Business Tenant
                </h2>
                <p style={{ fontSize: "12px", color: "#6b7280", margin: "2px 0 0 0" }}>
                  Provisions isolated workspace, edition, roles, and Director account.
                </p>
              </div>
              <button onClick={() => setShowOnboardModal(false)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleOnboard} style={{ padding: "18px 22px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: "12px", marginBottom: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Business / Dealership Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Falcon Motors Multan"
                    value={formData.dealershipName}
                    onChange={(e) => setFormData({ ...formData, dealershipName: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="FM-03"
                    value={formData.dealershipCode}
                    onChange={(e) => setFormData({ ...formData, dealershipCode: e.target.value.toUpperCase() })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px", fontFamily: "monospace" }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", marginBottom: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Product Edition *
                  </label>
                  <select
                    value={formData.editionKey}
                    onChange={(e) => setFormData({ ...formData, editionKey: e.target.value as any, enabledModules: [] })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  >
                    <option value="workshop">AutoCare Workshop</option>
                    <option value="erp">AutoCare ERP</option>
                    <option value="dealer">AutoCare Dealer</option>
                    <option value="custom">Custom Edition</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Subscription
                  </label>
                  <select
                    value={formData.subscriptionStatus}
                    onChange={(e) => setFormData({ ...formData, subscriptionStatus: e.target.value as any })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial (14 days)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Grace Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={formData.gracePeriodDays}
                    onChange={(e) => setFormData({ ...formData, gracePeriodDays: Number(e.target.value) })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
              </div>

              {selectedEditionTemplate && (
                <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "10px 12px", marginBottom: "12px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#374151", marginBottom: "6px" }}>
                    Optional Modules ({formData.editionKey === "custom" ? "Select modules for Custom Edition" : "Optional add-ons such as Growth"})
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {selectedEditionTemplate.modules
                      .filter((m) => m.availability === "optional" && m.is_implemented)
                      .map((m) => {
                        const checked = formData.enabledModules.includes(m.key)
                        return (
                          <label key={m.key} style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...formData.enabledModules, m.key]
                                  : formData.enabledModules.filter((k) => k !== m.key)
                                setFormData({ ...formData, enabledModules: next })
                              }}
                            />
                            {m.name}
                          </label>
                        )
                      })}
                  </div>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "12px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>City *</label>
                  <input
                    type="text"
                    required
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>Official Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="info@falconmotors.pk"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>Phone</label>
                  <input
                    type="text"
                    placeholder="061-4501234"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>Address</label>
                  <input
                    type="text"
                    placeholder="Main Boulevard"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }}
                  />
                </div>
              </div>

              <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "8px", padding: "12px 14px", marginBottom: "16px" }}>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#92400e", marginBottom: "8px" }}>
                  Initial Managing Director Account
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "8px" }}>
                  <input
                    type="text"
                    required
                    placeholder="Director Full Name *"
                    value={formData.directorName}
                    onChange={(e) => setFormData({ ...formData, directorName: e.target.value })}
                    style={{ width: "100%", padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "5px", background: "#fff" }}
                  />
                  <input
                    type="email"
                    required
                    placeholder="Director Email *"
                    value={formData.directorEmail}
                    onChange={(e) => setFormData({ ...formData, directorEmail: e.target.value })}
                    style={{ width: "100%", padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "5px", background: "#fff" }}
                  />
                </div>
                <input
                  type="text"
                  required
                  value={formData.directorPassword}
                  onChange={(e) => setFormData({ ...formData, directorPassword: e.target.value })}
                  style={{ width: "100%", padding: "6px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "5px", background: "#fff", fontFamily: "monospace" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button type="button" onClick={() => setShowOnboardModal(false)} style={{ padding: "8px 14px", background: "#fff", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", cursor: "pointer" }}>
                  Cancel
                </button>
                <button type="submit" disabled={submitting} style={{ padding: "8px 16px", background: "var(--brand, #ee703d)", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  {submitting ? "Provisioning..." : "Onboard Business"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Business Modal */}
      {selectedTenantId && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "12px",
              width: "100%",
              maxWidth: "820px",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
            }}
          >
            {/* Modal Header */}
            <div style={{ padding: "16px 22px", borderBottom: "1px solid #e5e7eb", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <h2 style={{ fontSize: "17px", fontWeight: 700, margin: 0 }}>
                    {tenantDetail?.name || "Loading business..."}
                  </h2>
                  {tenantDetail && <Badge styleDef={STATUS_BADGE[tenantDetail.status] || STATUS_BADGE.active} />}
                  {tenantDetail && <Badge styleDef={SUB_BADGE[tenantDetail.subscription_status] || SUB_BADGE.active} />}
                </div>
                <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "3px" }}>
                  {tenantDetail?.code} · {tenantDetail?.edition_name || "—"}
                </div>
              </div>
              <button onClick={() => setSelectedTenantId(null)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                <X size={18} />
              </button>
            </div>

            {/* Tabs */}
            <div style={{ display: "flex", gap: "4px", padding: "10px 22px 0", borderBottom: "1px solid #e5e7eb", background: "#f9fafb" }}>
              {[
                { key: "profile", label: "Profile & Subscription", icon: Settings2 },
                { key: "modules", label: "Edition, Modules & Features", icon: Layers },
                { key: "pages", label: "Page Configuration", icon: Building2 },
                { key: "lifecycle", label: "Lifecycle", icon: PauseCircle },
                { key: "audit", label: "Audit Trail", icon: History },
              ].map((t) => {
                const Icon = t.icon
                const active = activeTab === t.key
                return (
                  <button
                    key={t.key}
                    onClick={() => setActiveTab(t.key as any)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 12px",
                      fontSize: "12px",
                      fontWeight: active ? 700 : 500,
                      color: active ? "#ee703d" : "#4b5563",
                      background: active ? "#fff" : "transparent",
                      border: "1px solid",
                      borderColor: active ? "#e5e7eb #e5e7eb #fff" : "transparent",
                      borderRadius: "8px 8px 0 0",
                      marginBottom: "-1px",
                      cursor: "pointer",
                    }}
                  >
                    <Icon size={14} />
                    {t.label}
                  </button>
                )
              })}
            </div>

            {/* Tab Content */}
            <div style={{ padding: "20px 22px", overflowY: "auto", flex: 1 }}>
              {detailLoading ? (
                <div style={{ padding: "40px", textAlign: "center", color: "#6b7280" }}>
                  <Loader2 size={24} className="animate-spin" style={{ margin: "0 auto 8px" }} />
                  Loading configuration...
                </div>
              ) : activeTab === "profile" ? (
                <form onSubmit={handleSaveProfile}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>Business Name</label>
                      <input type="text" value={editProfile.name} onChange={(e) => setEditProfile({ ...editProfile, name: e.target.value })} style={{ width: "100%", padding: "7px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>City</label>
                      <input type="text" value={editProfile.city} onChange={(e) => setEditProfile({ ...editProfile, city: e.target.value })} style={{ width: "100%", padding: "7px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>Email</label>
                      <input type="email" value={editProfile.email} onChange={(e) => setEditProfile({ ...editProfile, email: e.target.value })} style={{ width: "100%", padding: "7px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>Phone</label>
                      <input type="text" value={editProfile.phone} onChange={(e) => setEditProfile({ ...editProfile, phone: e.target.value })} style={{ width: "100%", padding: "7px 10px", fontSize: "13px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                    </div>
                  </div>

                  <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "14px", marginBottom: "16px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                      <strong style={{ fontSize: "13px", color: "#111827" }}>Subscription & Grace Period Policy</strong>
                      <button
                        type="button"
                        disabled={savingDetail}
                        onClick={() => handleExtendGrace(7)}
                        style={{ padding: "5px 10px", fontSize: "11px", fontWeight: 600, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: "6px", cursor: "pointer" }}
                      >
                        + Extend Grace (+7 Days)
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 1fr 120px", gap: "10px" }}>
                      <div>
                        <label style={{ display: "block", fontSize: "11px", fontWeight: 600, marginBottom: "4px" }}>Subscription Status</label>
                        <select value={editProfile.subscriptionStatus} onChange={(e) => setEditProfile({ ...editProfile, subscriptionStatus: e.target.value as any })} style={{ width: "100%", padding: "7px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px", background: "#fff" }}>
                          <option value="active">Active</option>
                          <option value="trial">Trial</option>
                          <option value="past_due">Past Due</option>
                          <option value="cancelled">Cancelled</option>
                          <option value="expired">Expired</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: "11px", fontWeight: 600, marginBottom: "4px" }}>Grace Days</label>
                        <input type="number" min={0} max={90} value={editProfile.gracePeriodDays} onChange={(e) => setEditProfile({ ...editProfile, gracePeriodDays: Number(e.target.value) })} style={{ width: "100%", padding: "7px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: "11px", fontWeight: 600, marginBottom: "4px" }}>Post-Grace Policy</label>
                        <select value={editProfile.restrictedAccessPolicy} onChange={(e) => setEditProfile({ ...editProfile, restrictedAccessPolicy: e.target.value as any })} style={{ width: "100%", padding: "7px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px", background: "#fff" }}>
                          <option value="warn_only">Warn Only (Allow Access)</option>
                          <option value="read_only">Read-Only After Grace</option>
                          <option value="suspended">Block After Grace</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: "11px", fontWeight: 600, marginBottom: "4px" }}>User Limit</label>
                        <input type="number" min={1} placeholder="Unlimited" value={editProfile.userLimitOverride} onChange={(e) => setEditProfile({ ...editProfile, userLimitOverride: e.target.value })} style={{ width: "100%", padding: "7px 8px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                      </div>
                    </div>

                    {tenantDetail?.subscription?.warningMessage && (
                      <div style={{ marginTop: "10px", fontSize: "12px", color: "#92400e" }}>
                        Current status notice: {tenantDetail.subscription.warningMessage}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12px", fontWeight: 600, marginBottom: "4px" }}>Configuration Notes</label>
                    <textarea rows={2} value={editProfile.configNotes} onChange={(e) => setEditProfile({ ...editProfile, configNotes: e.target.value })} style={{ width: "100%", padding: "7px 10px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "6px" }} />
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button type="submit" disabled={savingDetail} style={{ padding: "8px 16px", background: "#ee703d", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}>
                      {savingDetail ? "Saving..." : "Save Profile & Subscription"}
                    </button>
                  </div>
                </form>
              ) : activeTab === "modules" ? (
                <div>
                  {/* Edition Switcher */}
                  <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "12px 14px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1e3a8a" }}>Assigned Product Edition</div>
                      <div style={{ fontSize: "11px", color: "#1d4ed8" }}>
                        Switching editions updates available modules without granting extra permissions to existing user roles.
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <select
                        value={pendingEditionKey}
                        onChange={(e) => setPendingEditionKey(e.target.value)}
                        style={{ padding: "7px 10px", fontSize: "12px", border: "1px solid #93c5fd", borderRadius: "6px", background: "#fff" }}
                      >
                        {editions.map((ed) => (
                          <option key={ed.key} value={ed.key}>{ed.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={savingDetail || pendingEditionKey === tenantDetail?.edition_key}
                        onClick={handleChangeEdition}
                        style={{
                          padding: "7px 12px",
                          fontSize: "12px",
                          fontWeight: 600,
                          background: "#2563eb",
                          color: "#fff",
                          border: "none",
                          borderRadius: "6px",
                          cursor: "pointer",
                          opacity: pendingEditionKey === tenantDetail?.edition_key ? 0.5 : 1,
                        }}
                      >
                        Apply Edition
                      </button>
                    </div>
                  </div>

                  {/* Module Overrides List */}
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "8px" }}>
                    Module Availability & Optional Add-ons (including Growth Modules)
                  </div>
                  <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", overflow: "hidden" }}>
                    {moduleDetails.map((m) => (
                      <div
                        key={m.key}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 14px",
                          borderBottom: "1px solid #f3f4f6",
                          background: m.category === "growth" ? "#fffbeb44" : "#fff",
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <strong style={{ fontSize: "13px", color: "#111827" }}>{m.name}</strong>
                            <span style={{ fontSize: "10px", textTransform: "uppercase", padding: "1px 6px", borderRadius: "4px", background: "#f3f4f6", color: "#4b5563" }}>
                              {m.category}
                            </span>
                            {m.availability === "optional" && (
                              <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "4px", background: "#fef3c7", color: "#92400e", fontWeight: 600 }}>
                                Optional
                              </span>
                            )}
                            {m.availability === "unavailable" && (
                              <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "4px", background: "#f3f4f6", color: "#6b7280" }}>
                                Outside Edition
                              </span>
                            )}
                            {!m.isImplemented && (
                              <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "4px", background: "#ede9fe", color: "#6d28d9" }}>
                                Phase 3–5 Roadmap
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: "11px", color: "#6b7280", marginTop: "2px" }}>{m.description}</div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {m.isCore ? (
                            <span style={{ fontSize: "11px", fontWeight: 600, color: "#166534" }}>Core (Always On)</span>
                          ) : (
                            <button
                              type="button"
                              disabled={savingDetail}
                              onClick={() => handleToggleModule(m, !m.effectiveEnabled, m.availability === "unavailable" && !m.effectiveEnabled)}
                              style={{
                                padding: "5px 12px",
                                fontSize: "12px",
                                fontWeight: 600,
                                borderRadius: "6px",
                                cursor: "pointer",
                                border: "1px solid",
                                borderColor: m.effectiveEnabled ? "#bbf7d0" : "#d1d5db",
                                background: m.effectiveEnabled ? "#f0fdf4" : "#f9fafb",
                                color: m.effectiveEnabled ? "#166534" : "#4b5563",
                              }}
                            >
                              {m.effectiveEnabled ? "Enabled" : m.availability === "unavailable" ? "Grant & Enable" : "Disabled"}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Granular Feature Flags */}
                  {featureDetails.length > 0 && (
                    <div style={{ marginTop: "18px" }}>
                      <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "8px" }}>
                        Granular Feature Flags & Dependencies
                      </div>
                      <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", overflow: "hidden" }}>
                        {featureDetails.map((f) => (
                          <div
                            key={f.key}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              padding: "8px 14px",
                              borderBottom: "1px solid #f3f4f6",
                              background: "#fff",
                            }}
                          >
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <strong style={{ fontSize: "12px", color: "#111827" }}>{f.name}</strong>
                                <span style={{ fontSize: "10px", fontFamily: "monospace", color: "#6b7280" }}>{f.moduleKey}</span>
                                {(f.dependsOnModules.length > 0 || f.dependsOnFeatures.length > 0) && (
                                  <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "4px", background: "#eff6ff", color: "#1d4ed8" }}>
                                    Requires: {[...f.dependsOnModules, ...f.dependsOnFeatures].join(", ")}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: "11px", color: "#6b7280" }}>{f.description}</div>
                            </div>
                            <button
                              type="button"
                              disabled={savingDetail}
                              onClick={() => handleToggleFeature(f, !f.effectiveEnabled, { enableWithDependencies: true })}
                              style={{
                                padding: "4px 10px",
                                fontSize: "11px",
                                fontWeight: 600,
                                borderRadius: "6px",
                                cursor: "pointer",
                                border: "1px solid",
                                borderColor: f.effectiveEnabled ? "#bbf7d0" : "#d1d5db",
                                background: f.effectiveEnabled ? "#f0fdf4" : "#f9fafb",
                                color: f.effectiveEnabled ? "#166534" : "#4b5563",
                              }}
                            >
                              {f.effectiveEnabled ? "Enabled" : "Disabled"}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : activeTab === "pages" ? (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#111827" }}>Sidebar Page Configuration</div>
                      <div style={{ fontSize: "11px", color: "#6b7280" }}>
                        Customize navigation labels, sidebar groups, sort order, and visibility. Backend authorization remains enforced regardless of visibility.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={savingDetail}
                      onClick={handleSavePages}
                      style={{ padding: "7px 14px", fontSize: "12px", fontWeight: 600, background: "#ee703d", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}
                    >
                      {savingDetail ? "Saving..." : "Save Page Config"}
                    </button>
                  </div>
                  <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", overflow: "hidden" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                      <thead>
                        <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb", textAlign: "left" }}>
                          <th style={{ padding: "8px 10px" }}>Page Label</th>
                          <th style={{ padding: "8px 10px" }}>Sidebar Group</th>
                          <th style={{ padding: "8px 10px", width: "70px" }}>Order</th>
                          <th style={{ padding: "8px 10px", width: "80px" }}>Visible</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageConfigs.map((pg, idx) => (
                          <tr key={pg.key} style={{ borderBottom: "1px solid #f3f4f6" }}>
                            <td style={{ padding: "6px 10px" }}>
                              <input
                                type="text"
                                value={pg.label}
                                onChange={(e) => {
                                  const next = [...pageConfigs]
                                  next[idx] = { ...pg, label: e.target.value }
                                  setPageConfigs(next)
                                }}
                                style={{ width: "100%", padding: "4px 6px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "4px" }}
                              />
                            </td>
                            <td style={{ padding: "6px 10px" }}>
                              <input
                                type="text"
                                value={pg.group}
                                onChange={(e) => {
                                  const next = [...pageConfigs]
                                  next[idx] = { ...pg, group: e.target.value }
                                  setPageConfigs(next)
                                }}
                                style={{ width: "100%", padding: "4px 6px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "4px" }}
                              />
                            </td>
                            <td style={{ padding: "6px 10px" }}>
                              <input
                                type="number"
                                value={pg.order}
                                onChange={(e) => {
                                  const next = [...pageConfigs]
                                  next[idx] = { ...pg, order: Number(e.target.value) }
                                  setPageConfigs(next)
                                }}
                                style={{ width: "60px", padding: "4px 6px", fontSize: "12px", border: "1px solid #d1d5db", borderRadius: "4px" }}
                              />
                            </td>
                            <td style={{ padding: "6px 10px", textAlign: "center" }}>
                              <input
                                type="checkbox"
                                checked={pg.configuredVisible}
                                onChange={(e) => {
                                  const next = [...pageConfigs]
                                  next[idx] = { ...pg, configuredVisible: e.target.checked }
                                  setPageConfigs(next)
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : activeTab === "lifecycle" ? (
                <div style={{ display: "grid", gap: "16px" }}>
                  <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "14px" }}>
                    <div style={{ fontSize: "13px", fontWeight: 700, color: "#111827", marginBottom: "4px" }}>
                      Non-Destructive Tenant Lifecycle Policy
                    </div>
                    <p style={{ fontSize: "12px", color: "#4b5563", margin: 0 }}>
                      Suspending or archiving a business blocks login and API access for its users while preserving 100% of historical work orders, invoices, inventory, and audit logs.
                    </p>
                  </div>

                  {tenantDetail?.status === "active" ? (
                    <div style={{ border: "1px solid #fecaca", background: "#fef2f2", borderRadius: "8px", padding: "14px" }}>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#991b1b", marginBottom: "8px" }}>
                        Suspend Business Access
                      </div>
                      <input
                        type="text"
                        placeholder="Mandatory reason (e.g. Non-payment past grace, security review)..."
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                        style={{ width: "100%", padding: "8px 10px", fontSize: "12px", border: "1px solid #fca5a5", borderRadius: "6px", background: "#fff", marginBottom: "10px" }}
                      />
                      <button
                        type="button"
                        disabled={savingDetail}
                        onClick={() => handleLifecycleAction("suspend")}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 14px", fontSize: "12px", fontWeight: 600, background: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}
                      >
                        <PauseCircle size={14} />
                        Suspend Business
                      </button>
                    </div>
                  ) : (
                    <div style={{ border: "1px solid #bbf7d0", background: "#f0fdf4", borderRadius: "8px", padding: "14px" }}>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#166534", marginBottom: "8px" }}>
                        Reactivate Business Access
                      </div>
                      <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#166534", marginBottom: "10px", cursor: "pointer" }}>
                        <input type="checkbox" checked={reactivateSub} onChange={(e) => setReactivateSub(e.target.checked)} />
                        Also set subscription status to Active (clear past-due grace clock)
                      </label>
                      <button
                        type="button"
                        disabled={savingDetail}
                        onClick={() => handleLifecycleAction("reactivate")}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 14px", fontSize: "12px", fontWeight: 600, background: "#16a34a", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}
                      >
                        <PlayCircle size={14} />
                        Reactivate Business
                      </button>
                    </div>
                  )}

                  {tenantDetail?.status !== "archived" && (
                    <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", padding: "14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 700, color: "#374151" }}>Archive Business</div>
                        <div style={{ fontSize: "12px", color: "#6b7280" }}>Marks tenant as archived without deleting any historical records.</div>
                      </div>
                      <button
                        type="button"
                        disabled={savingDetail}
                        onClick={() => handleLifecycleAction("archive")}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 14px", fontSize: "12px", fontWeight: 600, background: "#4b5563", color: "#fff", border: "none", borderRadius: "6px", cursor: "pointer" }}
                      >
                        <Archive size={14} />
                        Archive
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "10px" }}>
                    Tenant Platform & Configuration Audit Trail ({tenantAudit.length})
                  </div>
                  {tenantAudit.length === 0 ? (
                    <p style={{ fontSize: "12px", color: "#6b7280" }}>No audit events recorded yet.</p>
                  ) : (
                    <div style={{ display: "grid", gap: "8px" }}>
                      {tenantAudit.map((entry) => (
                        <div key={entry.id} style={{ border: "1px solid #e5e7eb", borderRadius: "8px", padding: "10px 12px", fontSize: "12px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ color: "#111827" }}>{entry.action}</strong>
                            <span style={{ fontSize: "11px", color: "#6b7280" }}>
                              {new Date(entry.created_at).toLocaleString()}
                            </span>
                          </div>
                          <div style={{ fontSize: "11px", color: "#4b5563", marginTop: "3px" }}>
                            Actor: {entry.actor_name || entry.actor_email || "System Migration"}
                          </div>
                          {entry.details && (
                            <pre style={{ margin: "6px 0 0", padding: "6px 8px", background: "#f9fafb", borderRadius: "4px", fontSize: "11px", overflowX: "auto" }}>
                              {JSON.stringify(entry.details, null, 2)}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
