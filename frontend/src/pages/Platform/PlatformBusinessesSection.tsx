import React, { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Avatar, Badge, Button, CardHead, Modal, PageHeading } from "../../components/ui"

function statusBadgeLabel(status: string) {
  if (status === "active") return "Active"
  if (status === "pending" || status === "trial" || status === "past_due") return "Pending"
  return "Cancelled"
}

// ============================================================================
// 2. Businesses / Tenants List (/platform/businesses)
// ============================================================================
export function BusinessesListPage({ notify }: { notify: (msg: string) => void }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [editions, setEditions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [search, setSearch] = useState(searchParams.get("q") || "")
  const [editionFilter, setEditionFilter] = useState(searchParams.get("edition") || "all")
  const [businessTypeFilter, setBusinessTypeFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all")
  const [subFilter, setSubFilter] = useState(searchParams.get("subscription") || "all")
  const [sortBy, setSortBy] = useState("created_at")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")
  const [page, setPage] = useState(0)
  const limit = 15

  const [showCreate, setShowCreate] = useState(searchParams.get("create") === "1")
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState("")
  const [confirmAction, setConfirmAction] = useState<{ tenant: any; action: "suspend" | "reactivate" | "archive"; reason: string } | null>(null)

  const [form, setForm] = useState({
    dealershipName: "",
    dealershipCode: "",
    businessType: "workshop",
    directorName: "",
    directorEmail: "",
    directorPassword: "DemoPassword123!",
    email: "",
    phone: "",
    address: "",
    country: "Pakistan",
    city: "Lahore",
    editionKey: "workshop",
    subscriptionPlan: "standard",
    subscriptionStatus: "active" as "active" | "trial",
    status: "active" as "active" | "pending",
    gracePeriodDays: 7,
  })

  async function loadBusinesses() {
    setLoading(true)
    setError("")
    try {
      const qs = new URLSearchParams({
        sortBy,
        sortDir,
        limit: String(limit),
        offset: String(page * limit),
      })
      if (search.trim()) qs.set("search", search.trim())
      if (editionFilter !== "all") qs.set("edition", editionFilter)
      if (businessTypeFilter !== "all") qs.set("businessType", businessTypeFilter)
      if (statusFilter !== "all") qs.set("status", statusFilter)
      if (subFilter !== "all") qs.set("subscriptionStatus", subFilter)

      const [tenRes, edRes] = await Promise.all([
        fetchBackendApi<{ total: number; items: any[] }>(`platform/tenants?${qs.toString()}`),
        editions.length === 0 ? fetchBackendApi<{ items: any[] }>("platform/editions") : Promise.resolve(null),
      ])
      if (tenRes) {
        setItems(tenRes.items || [])
        setTotal(tenRes.total || 0)
      }
      if (edRes?.items) setEditions(edRes.items)
    } catch (err: any) {
      setError(err?.message || "Failed to load registered businesses")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (searchParams.get("create") === "1") {
      navigate("/platform/businesses/onboard", { replace: true })
    }
  }, [searchParams, navigate])

  useEffect(() => {
    loadBusinesses()
  }, [search, editionFilter, businessTypeFilter, statusFilter, subFilter, sortBy, sortDir, page])

  function toggleSort(col: string) {
    if (sortBy === col) {
      setSortDir(sortDir === "asc" ? "desc" : "asc")
    } else {
      setSortBy(col)
      setSortDir("asc")
    }
    setPage(0)
  }

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setFormError("")
    try {
      const res = await fetchBackendApi<{ success: boolean; message: string; tenant: any }>("platform/tenants", {
        method: "POST",
        body: JSON.stringify(form),
      })
      notify(res?.message || "Business created and provisioned.")
      setShowCreate(false)
      if (searchParams.has("create")) {
        searchParams.delete("create")
        setSearchParams(searchParams, { replace: true })
      }
      if (res?.tenant?.id) {
        navigate(`/platform/businesses/${res.tenant.id}`)
      } else {
        loadBusinesses()
      }
    } catch (err: any) {
      setFormError(err?.message || "Failed to create business")
    } finally {
      setSubmitting(false)
    }
  }

  async function executeLifecycleAction() {
    if (!confirmAction) return
    if (confirmAction.action === "suspend" && !confirmAction.reason.trim()) {
      setFormError("Suspension reason is mandatory.")
      return
    }
    setSubmitting(true)
    setFormError("")
    try {
      await fetchBackendApi(`platform/tenants/${confirmAction.tenant.id}/${confirmAction.action}`, {
        method: "POST",
        body: JSON.stringify(
          confirmAction.action === "suspend"
            ? { reason: confirmAction.reason.trim() }
            : { activateSubscription: false }
        ),
      })
      notify(`Business ${confirmAction.action}d successfully.`)
      setConfirmAction(null)
      loadBusinesses()
    } catch (err: any) {
      setFormError(err?.message || `Failed to ${confirmAction.action} business`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Businesses / Tenants"
        description="Manage all dealerships, workshops, and integrated automotive businesses registered on AutoCare."
      >
        <Button variant="primary" onClick={() => navigate("/platform/businesses/onboard")}>
          <Plus size={15} /> Onboard New Business
        </Button>
      </PageHeading>

      {error && (
        <div className="warning-box" role="alert">
          <ShieldAlert size={17} />
          <p>{error}</p>
        </div>
      )}

      <div className="card">
        <div className="filter-bar" style={{ flexWrap: "wrap" }}>
          <div className="table-search">
            <Search size={16} />
            <input
              aria-label="Search businesses"
              placeholder="Search business name, code, or city..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0) }}
            />
          </div>
          <select aria-label="Filter by edition" value={editionFilter} onChange={(e) => { setEditionFilter(e.target.value); setPage(0) }}>
            <option value="all">All Editions</option>
            {editions.map((ed) => (
              <option key={ed.key} value={ed.key}>{ed.name}</option>
            ))}
          </select>
          <select aria-label="Filter by business type" value={businessTypeFilter} onChange={(e) => { setBusinessTypeFilter(e.target.value); setPage(0) }}>
            <option value="all">All Types</option>
            <option value="workshop">Workshop</option>
            <option value="dealership">Dealership</option>
            <option value="3s_dealership">3S Dealership & ERP</option>
            <option value="fleet">Fleet Operator</option>
          </select>
          <select aria-label="Filter by tenant status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0) }}>
            <option value="all">All Tenant Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="pending">Pending</option>
            <option value="archived">Archived</option>
          </select>
          <select aria-label="Filter by subscription status" value={subFilter} onChange={(e) => { setSubFilter(e.target.value); setPage(0) }}>
            <option value="all">All Subscriptions</option>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
            <option value="past_due">Past Due</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading ? (
          <div className="empty">
            <Loader2 size={24} className="animate-spin" />
            <p>Loading registered businesses...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty">
            <h3>No matching businesses found</h3>
            <p>Adjust your search filters or onboard a new business account.</p>
          </div>
        ) : (
          <div className="table-scroll" role="region" aria-label="Registered businesses" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col" aria-sort={sortBy === "name" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("name")}>BUSINESS</button>
                  </th>
                  <th scope="col" aria-sort={sortBy === "code" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("code")}>CODE & TYPE</button>
                  </th>
                  <th scope="col">EDITION</th>
                  <th scope="col" aria-sort={sortBy === "status" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("status")}>TENANT STATUS</button>
                  </th>
                  <th scope="col" aria-sort={sortBy === "subscription_status" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("subscription_status")}>SUBSCRIPTION</button>
                  </th>
                  <th scope="col" aria-sort={sortBy === "user_count" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("user_count")}>USERS / LOCATIONS</button>
                  </th>
                  <th scope="col" aria-sort={sortBy === "created_at" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort("created_at")}>REGISTERED / LAST ACTIVITY</button>
                  </th>
                  <th scope="col">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link to={`/platform/businesses/${t.id}`} className="record-link">
                        <strong>{t.name}</strong>
                      </Link>
                      <span className="cell-sub">{t.city || "—"}, {t.country || "Pakistan"}</span>
                    </td>
                    <td>
                      <strong>{t.code}</strong>
                      <span className="cell-sub" style={{ textTransform: "capitalize" }}>{(t.business_type || "workshop").replace(/_/g, " ")}</span>
                    </td>
                    <td>
                      <strong>{t.edition_name || "AutoCare Workshop"}</strong>
                      <span className="cell-sub">{t.enabledModuleCount ?? 0} active modules</span>
                    </td>
                    <td>
                      <Badge>{statusBadgeLabel(t.status)}</Badge>
                      <span className="cell-sub" style={{ textTransform: "capitalize" }}>{t.status}</span>
                    </td>
                    <td>
                      <Badge>{statusBadgeLabel(t.subscription_status)}</Badge>
                      <span className="cell-sub">
                        {t.subscription_status} · {t.subscription_plan || "standard"}
                      </span>
                    </td>
                    <td>
                      <strong>{t.user_count} users</strong>
                      <span className="cell-sub">{t.workshop_count} location(s)</span>
                    </td>
                    <td>
                      <strong>{new Date(t.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</strong>
                      <span className="cell-sub">
                        Last: {t.last_activity_at ? new Date(t.last_activity_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <Button variant="secondary" onClick={() => navigate(`/platform/businesses/${t.id}`)}>
                          Details
                        </Button>
                        {t.status === "active" ? (
                          <Button variant="ghost" onClick={() => { setFormError(""); setConfirmAction({ tenant: t, action: "suspend", reason: "" }) }}>
                            Suspend
                          </Button>
                        ) : (
                          <Button variant="ghost" onClick={() => { setFormError(""); setConfirmAction({ tenant: t, action: "reactivate", reason: "" }) }}>
                            Reactivate
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="table-footer">
          <span>
            Showing {items.length === 0 ? 0 : page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total} businesses
          </span>
          <div>
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} aria-label="Previous page">
              <ChevronLeft size={14} />
            </Button>
            <Button variant="secondary" disabled={(page + 1) * limit >= total} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      </div>

      {/* Create Business Modal */}
      {showCreate && (
        <Modal title="Onboard New Business Account" onClose={() => setShowCreate(false)}>
          <form className="form" onSubmit={handleCreateBusiness}>
            {formError && <div className="warning-box" role="alert"><p>{formError}</p></div>}
            <div className="form-grid">
              <label>
                Business Name *
                <input required value={form.dealershipName} onChange={(e) => setForm({ ...form, dealershipName: e.target.value })} placeholder="Falcon Motors Multan" />
              </label>
              <label>
                Business Code *
                <input required value={form.dealershipCode} onChange={(e) => setForm({ ...form, dealershipCode: e.target.value.toUpperCase() })} placeholder="FM-03" />
              </label>
              <label>
                Business Type *
                <select value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })}>
                  <option value="workshop">Independent Workshop</option>
                  <option value="dealership">Vehicle Dealership</option>
                  <option value="3s_dealership">3S Dealership & Workshop</option>
                  <option value="fleet">Fleet Maintenance</option>
                </select>
              </label>
              <label>
                Assigned Edition *
                <select value={form.editionKey} onChange={(e) => setForm({ ...form, editionKey: e.target.value })}>
                  {editions.length > 0 ? (
                    editions.map((ed) => <option key={ed.key} value={ed.key}>{ed.name}</option>)
                  ) : (
                    <>
                      <option value="workshop">AutoCare Workshop</option>
                      <option value="dealer">AutoCare Dealer</option>
                      <option value="erp">AutoCare ERP</option>
                      <option value="custom">Custom Edition</option>
                    </>
                  )}
                </select>
              </label>
              <label>
                Country *
                <input required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
              </label>
              <label>
                City *
                <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </label>
              <label>
                Business Email *
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="contact@falconmotors.pk" />
              </label>
              <label>
                Phone
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="061-4501234" />
              </label>
              <label>
                Subscription Plan
                <select value={form.subscriptionPlan} onChange={(e) => setForm({ ...form, subscriptionPlan: e.target.value })}>
                  <option value="starter">Starter</option>
                  <option value="standard">Standard</option>
                  <option value="enterprise">Enterprise 3S</option>
                </select>
              </label>
              <label>
                Subscription Status
                <select value={form.subscriptionStatus} onChange={(e) => setForm({ ...form, subscriptionStatus: e.target.value as any })}>
                  <option value="active">Active</option>
                  <option value="trial">Trial (14 Days)</option>
                </select>
              </label>
              <label>
                Initial Tenant Status
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })}>
                  <option value="active">Active</option>
                  <option value="pending">Pending Activation</option>
                </select>
              </label>
              <label>
                Address
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Main Boulevard" />
              </label>
            </div>

            <h3>Initial Business Administrator / Contact Person</h3>
            <div className="form-grid">
              <label>
                Administrator Full Name *
                <input required value={form.directorName} onChange={(e) => setForm({ ...form, directorName: e.target.value })} placeholder="Imran Ashraf" />
              </label>
              <label>
                Administrator Login Email *
                <input type="email" required value={form.directorEmail} onChange={(e) => setForm({ ...form, directorEmail: e.target.value })} placeholder="imran@falconmotors.pk" />
              </label>
              <label>
                Initial Password *
                <input type="password" required minLength={8} value={form.directorPassword} onChange={(e) => setForm({ ...form, directorPassword: e.target.value })} />
              </label>
            </div>

            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? "Provisioning..." : "Create Business"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Lifecycle Confirmation Modal */}
      {confirmAction && (
        <Modal
          title={`Confirm ${confirmAction.action.charAt(0).toUpperCase() + confirmAction.action.slice(1)} — ${confirmAction.tenant.name}`}
          onClose={() => setConfirmAction(null)}
        >
          <div className="form">
            {formError && <div className="warning-box" role="alert"><p>{formError}</p></div>}
            <p className="muted">
              {confirmAction.action === "suspend"
                ? "Suspending this business immediately blocks tenant login and operational API access while preserving 100% of tenant records."
                : "Reactivating restores operational access for active business users."}
            </p>
            {confirmAction.action === "suspend" && (
              <label>
                Mandatory Suspension Reason *
                <input
                  required
                  autoFocus
                  value={confirmAction.reason}
                  onChange={(e) => setConfirmAction({ ...confirmAction, reason: e.target.value })}
                  placeholder="e.g. Overdue invoice past grace period / compliance review"
                />
              </label>
            )}
            <div className="form-actions">
              <Button type="button" variant="secondary" autoFocus={confirmAction.action !== "suspend"} onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" disabled={submitting} onClick={executeLifecycleAction}>
                {submitting ? "Processing..." : `Confirm ${confirmAction.action}`}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

// ============================================================================
// 3. Business Details Page (/platform/businesses/:id) — 7 Working Tabs
// ============================================================================
export function BusinessDetailsPage({ notify }: { notify: (msg: string) => void }) {
  const { id } = useParams<{ id: string }>()
  const [tab, setTab] = useState<"overview" | "configuration" | "users" | "locations" | "subscription" | "activity" | "audit">("overview")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [detail, setDetail] = useState<any>(null)
  const [editions, setEditions] = useState<any[]>([])
  const [usersData, setUsersData] = useState<{ items: any[]; availableRoles: any[]; workshops: any[] }>({ items: [], availableRoles: [], workshops: [] })
  const [locationsData, setLocationsData] = useState<{ workshops: any[]; departments: any[] }>({ workshops: [], departments: [] })
  const [activityItems, setActivityItems] = useState<any[]>([])
  const [userSearch, setUserSearch] = useState("")

  // Modals & Action states
  const [saving, setSaving] = useState(false)
  const [editModal, setEditModal] = useState(false)
  const [lifecycleModal, setLifecycleModal] = useState<{ action: "suspend" | "reactivate" | "archive"; reason: string; activateSub: boolean } | null>(null)
  const [addUserModal, setAddUserModal] = useState(false)
  const [addBranchModal, setAddBranchModal] = useState(false)
  const [editionPreview, setEditionPreview] = useState<any>(null)
  const [selectedEditionKey, setSelectedEditionKey] = useState("")

  const [editForm, setEditForm] = useState({
    name: "",
    businessType: "workshop",
    country: "Pakistan",
    city: "",
    address: "",
    phone: "",
    email: "",
    ntn: "",
    strn: "",
    configNotes: "",
  })

  const [newUserForm, setNewUserForm] = useState({ fullName: "", email: "", password: "DemoPassword123!", roleId: "", departmentCode: "DEP-MEC" })
  const [newBranchForm, setNewBranchForm] = useState({ name: "", city: "", address: "", phone: "", email: "" })
  const [subForm, setSubForm] = useState({
    subscriptionPlan: "standard",
    subscriptionStatus: "active",
    gracePeriodDays: 7,
    restrictedAccessPolicy: "warn_only",
    subscriptionEndsAt: "",
  })

  async function loadAll() {
    if (!id) return
    setLoading(true)
    setError("")
    try {
      const [detRes, edRes, usrRes, locRes, actRes] = await Promise.all([
        fetchBackendApi<any>(`platform/tenants/${id}`),
        fetchBackendApi<{ items: any[] }>("platform/editions"),
        fetchBackendApi<any>(`platform/tenants/${id}/users`),
        fetchBackendApi<any>(`platform/tenants/${id}/locations`),
        fetchBackendApi<any>(`platform/activity?dealershipId=${id}&limit=40`),
      ])
      if (detRes?.tenant) {
        setDetail(detRes)
        const t = detRes.tenant
        setSelectedEditionKey(detRes.capabilities?.tenant?.edition?.key || t.edition_key || "workshop")
        setEditForm({
          name: t.name || "",
          businessType: t.business_type || "workshop",
          country: t.country || "Pakistan",
          city: t.city || "",
          address: t.address || "",
          phone: t.phone || "",
          email: t.email || "",
          ntn: t.ntn || "",
          strn: t.strn || "",
          configNotes: t.config_notes || "",
        })
        setSubForm({
          subscriptionPlan: t.subscription_plan || "standard",
          subscriptionStatus: t.subscription_status || "active",
          gracePeriodDays: t.grace_period_days ?? 7,
          restrictedAccessPolicy: t.restricted_access_policy || "warn_only",
          subscriptionEndsAt: t.subscription_ends_at ? String(t.subscription_ends_at).slice(0, 10) : "",
        })
      }
      if (edRes?.items) setEditions(edRes.items)
      if (usrRes) {
        setUsersData(usrRes)
        if (!newUserForm.roleId && usrRes.availableRoles?.[0]?.id) {
          setNewUserForm((prev) => ({ ...prev, roleId: usrRes.availableRoles[0].id }))
        }
      }
      if (locRes) setLocationsData(locRes)
      if (actRes?.items) setActivityItems(actRes.items)
    } catch (err: any) {
      setError(err?.message || "Failed to load business details")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [id])

  async function handleSaveBusinessInfo(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      })
      notify("Business profile updated.")
      setEditModal(false)
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to update business")
    } finally {
      setSaving(false)
    }
  }

  async function handlePreviewEdition(nextKey: string) {
    setSelectedEditionKey(nextKey)
    if (!id || nextKey === detail?.tenant?.edition_key) {
      setEditionPreview(null)
      return
    }
    try {
      const prev = await fetchBackendApi<any>(`platform/tenants/${id}/edition-preview`, {
        method: "POST",
        body: JSON.stringify({ editionKey: nextKey }),
      })
      setEditionPreview(prev)
    } catch (err: any) {
      setError(err?.message || "Failed to preview edition impact")
    }
  }

  async function handleApplyEdition() {
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}/edition`, {
        method: "PUT",
        body: JSON.stringify({ editionKey: selectedEditionKey }),
      })
      notify("Assigned edition updated.")
      setEditionPreview(null)
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to apply edition")
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleCapability(type: "module" | "feature", item: any, nextEnabled: boolean) {
    if (!id) return
    setSaving(true)
    setError("")
    try {
      const body =
        type === "module"
          ? {
              moduleOverrides: [
                {
                  moduleKey: item.key,
                  isEnabled: nextEnabled,
                  explicitGrant: item.availability === "unavailable" && nextEnabled ? true : item.explicitGrant,
                },
              ],
              enableWithDependencies: nextEnabled,
              cascadeDisable: !nextEnabled,
            }
          : {
              featureOverrides: [
                {
                  featureKey: item.key,
                  isEnabled: nextEnabled,
                  explicitGrant: item.availability === "unavailable" && nextEnabled ? true : item.explicitGrant,
                },
              ],
              enableWithDependencies: nextEnabled,
              cascadeDisable: !nextEnabled,
            }

      await fetchBackendApi(`platform/tenants/${id}/capabilities`, {
        method: "PUT",
        body: JSON.stringify(body),
      })
      notify(`${item.name} ${nextEnabled ? "enabled" : "disabled"}.`)
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Capability update rejected by dependency rules")
    } finally {
      setSaving(false)
    }
  }

  async function handleLifecycleConfirm() {
    if (!id || !lifecycleModal) return
    if (lifecycleModal.action === "suspend" && !lifecycleModal.reason.trim()) {
      setError("Suspension reason is mandatory.")
      return
    }
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}/${lifecycleModal.action}`, {
        method: "POST",
        body: JSON.stringify(
          lifecycleModal.action === "suspend"
            ? { reason: lifecycleModal.reason.trim() }
            : { activateSubscription: lifecycleModal.activateSub }
        ),
      })
      notify(`Business ${lifecycleModal.action} completed.`)
      setLifecycleModal(null)
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Lifecycle action failed")
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}/users`, {
        method: "POST",
        body: JSON.stringify(newUserForm),
      })
      notify("Business user provisioned.")
      setAddUserModal(false)
      setNewUserForm((prev) => ({ ...prev, fullName: "", email: "" }))
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to create business user")
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdateTenantUser(userId: string, patch: any) {
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      })
      notify("User assignment updated.")
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to update user")
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/tenants/${id}/workshops`, {
        method: "POST",
        body: JSON.stringify(newBranchForm),
      })
      notify("Workshop location added.")
      setAddBranchModal(false)
      setNewBranchForm({ name: "", city: "", address: "", phone: "", email: "" })
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to add workshop branch")
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveSubscription(e: React.FormEvent, extendDays?: number) {
    e.preventDefault()
    if (!id) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/subscriptions/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...subForm,
          subscriptionEndsAt: subForm.subscriptionEndsAt ? new Date(subForm.subscriptionEndsAt).toISOString() : null,
          extendDays,
        }),
      })
      notify(extendDays ? `Subscription extended by ${extendDays} days.` : "Subscription updated.")
      loadAll()
    } catch (err: any) {
      setError(err?.message || "Failed to update subscription")
    } finally {
      setSaving(false)
    }
  }

  if (loading && !detail) {
    return (
      <div className="card empty">
        <Loader2 size={24} className="animate-spin" />
        <p>Loading business workspace details...</p>
      </div>
    )
  }

  if (!detail?.tenant) {
    return (
      <div className="card empty">
        <h3>Business not found</h3>
        <Link to="/platform/businesses">Return to Businesses</Link>
      </div>
    )
  }

  const t = detail.tenant
  const caps = detail.capabilities
  const filteredUsers = usersData.items.filter(
    (u) =>
      !userSearch.trim() ||
      u.full_name?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email?.toLowerCase().includes(userSearch.toLowerCase())
  )

  return (
    <>
      <div className="back-link">
        <Link to="/platform/businesses">
          <ArrowLeft size={14} /> Back to Businesses
        </Link>
      </div>

      <PageHeading
        title={`${t.name} (${t.code})`}
        description={`${t.edition_name || "AutoCare"} · ${(t.business_type || "workshop").replace(/_/g, " ")} · ${t.city || "—"}, ${t.country || "Pakistan"}`}
      >
        <Button variant="secondary" onClick={() => setEditModal(true)}>Edit Business</Button>
        {t.status === "active" ? (
          <Button variant="secondary" onClick={() => setLifecycleModal({ action: "suspend", reason: "", activateSub: false })}>
            Suspend
          </Button>
        ) : (
          <Button variant="primary" onClick={() => setLifecycleModal({ action: "reactivate", reason: "", activateSub: true })}>
            Reactivate
          </Button>
        )}
        {t.status !== "archived" && (
          <Button variant="ghost" onClick={() => setLifecycleModal({ action: "archive", reason: "", activateSub: false })}>
            Archive
          </Button>
        )}
      </PageHeading>

      {error && (
        <div className="warning-box" role="alert">
          <ShieldAlert size={17} />
          <p>{error}</p>
        </div>
      )}

      <div className="card">
        <div className="detail-tabs" role="tablist" aria-label="Business administration sections">
          {[
            ["overview", "Overview"],
            ["configuration", "Configuration"],
            ["users", `Users (${usersData.items.length})`],
            ["locations", `Locations (${locationsData.workshops.length})`],
            ["subscription", "Subscription"],
            ["activity", "Activity"],
            ["audit", `Audit History (${detail.auditTrail?.length || 0})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? "selected" : ""}
              onClick={() => setTab(key as any)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="detail-content">
          {tab === "overview" && (
            <div className="detail-grid">
              <div><small>Business Name</small><strong>{t.name}</strong></div>
              <div><small>Business Code</small><strong>{t.code}</strong></div>
              <div><small>Business Type</small><strong style={{ textTransform: "capitalize" }}>{(t.business_type || "workshop").replace(/_/g, " ")}</strong></div>
              <div><small>Assigned Edition</small><strong>{t.edition_name || "AutoCare Workshop"}</strong></div>
              <div><small>Tenant Status</small><strong><Badge>{statusBadgeLabel(t.status)}</Badge> ({t.status})</strong></div>
              <div><small>Subscription Status</small><strong><Badge>{statusBadgeLabel(t.subscription_status)}</Badge> ({t.subscription_status})</strong></div>
              <div><small>Contact Email & Phone</small><strong>{t.email || "—"} · {t.phone || "—"}</strong></div>
              <div><small>Address</small><strong>{t.address || "—"}, {t.city || "—"}, {t.country || "Pakistan"}</strong></div>
              <div><small>Active Users</small><strong>{t.active_user_count ?? usersData.items.length}</strong></div>
              <div><small>Workshop Locations & Departments</small><strong>{locationsData.workshops.length} workshops · {locationsData.departments.length} departments</strong></div>
              <div><small>Registration Date</small><strong>{new Date(t.created_at).toLocaleString()}</strong></div>
              <div><small>Tax Identifiers (NTN / STRN)</small><strong>{t.ntn || "—"} / {t.strn || "—"}</strong></div>
            </div>
          )}

          {tab === "configuration" && (
            <div>
              <div className="estimate-line" style={{ alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                <div>
                  <strong>Assigned Product Edition: {caps?.tenant?.edition?.name}</strong>
                  <div className="cell-sub">Edition Defaults + Authorized Tenant Overrides = Effective Configuration</div>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <select aria-label="Select edition" value={selectedEditionKey} onChange={(e) => handlePreviewEdition(e.target.value)}>
                    {editions.map((ed) => (
                      <option key={ed.key} value={ed.key}>{ed.name}</option>
                    ))}
                  </select>
                  <Button variant="primary" disabled={saving || selectedEditionKey === t.edition_key} onClick={handleApplyEdition}>
                    Apply Edition
                  </Button>
                </div>
              </div>

              {editionPreview && (
                <div className="warning-box">
                  <p>
                    <strong>Impact Preview ({editionPreview.currentEdition?.name} → {editionPreview.nextEdition?.name}):</strong>{" "}
                    Gained: {editionPreview.modulesGained?.map((m: any) => m.name).join(", ") || "None"} ·{" "}
                    Disabled: {editionPreview.modulesLost?.map((m: any) => m.name).join(", ") || "None"} ·{" "}
                    User role permissions remain untouched.
                  </p>
                </div>
              )}

              <h3>Module Availability & Tenant Overrides</h3>
              <div className="table-scroll" role="region" aria-label="Module configuration" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">MODULE</th>
                      <th scope="col">CATEGORY</th>
                      <th scope="col">DEPENDENCIES</th>
                      <th scope="col">EDITION RULE</th>
                      <th scope="col">OVERRIDE</th>
                      <th scope="col">EFFECTIVE STATE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(caps?.moduleDetails || []).map((m: any) => (
                      <tr key={m.key}>
                        <td>
                          <strong>{m.name}</strong>
                          <span className="cell-sub">{m.key}</span>
                        </td>
                        <td style={{ textTransform: "uppercase" }}>{m.category}</td>
                        <td>{m.dependsOn?.length ? m.dependsOn.join(", ") : "None"}</td>
                        <td>{m.availability}</td>
                        <td>{m.overrideEnabled !== null ? (m.explicitGrant ? "Explicit Grant" : "Tenant Override") : "Edition Default"}</td>
                        <td>
                          {m.isCore ? (
                            <Badge>Active</Badge>
                          ) : (
                            <Button
                              variant={m.effectiveEnabled ? "primary" : "secondary"}
                              disabled={saving}
                              onClick={() => handleToggleCapability("module", m, !m.effectiveEnabled)}
                            >
                              {m.effectiveEnabled ? "Enabled" : m.availability === "unavailable" ? "Grant & Enable" : "Disabled"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3>Optional & Granular Feature Flags</h3>
              <div className="table-scroll" role="region" aria-label="Feature configuration" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">FEATURE</th>
                      <th scope="col">PARENT MODULE</th>
                      <th scope="col">DEPENDENCIES</th>
                      <th scope="col">EFFECTIVE STATE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(caps?.featureDetails || []).map((f: any) => (
                      <tr key={f.key}>
                        <td>
                          <strong>{f.name}</strong>
                          <span className="cell-sub">{f.key}</span>
                        </td>
                        <td>{f.moduleKey}</td>
                        <td>{[...(f.dependsOnModules || []), ...(f.dependsOnFeatures || [])].join(", ") || "None"}</td>
                        <td>
                          <Button
                            variant={f.effectiveEnabled ? "primary" : "secondary"}
                            disabled={saving}
                            onClick={() => handleToggleCapability("feature", f, !f.effectiveEnabled)}
                          >
                            {f.effectiveEnabled ? "Enabled" : "Disabled"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "users" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", gap: "12px", flexWrap: "wrap" }}>
                <input
                  aria-label="Search business users"
                  placeholder="Search user name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{ minWidth: "240px" }}
                />
                <Button variant="primary" onClick={() => setAddUserModal(true)}>
                  <Plus size={14} /> Invite / Create Business User
                </Button>
              </div>
              {filteredUsers.length === 0 ? (
                <div className="empty"><p>No business users match your filter.</p></div>
              ) : (
                <div className="table-scroll" role="region" aria-label="Business users" tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">USER</th>
                        <th scope="col">WORKSHOP / DEPT</th>
                        <th scope="col">ASSIGNED ROLE</th>
                        <th scope="col">STATUS</th>
                        <th scope="col">LAST LOGIN</th>
                        <th scope="col">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => (
                        <tr key={`${u.id}-${u.workshop_id}`}>
                          <td>
                            <div className="customer-cell">
                              <Avatar name={u.full_name} />
                              <div>
                                <strong>{u.full_name}</strong>
                                <small>{u.email}</small>
                              </div>
                            </div>
                          </td>
                          <td>
                            <strong>{u.workshop_name}</strong>
                            <span className="cell-sub">{u.department_code || "DEP-MEC"}</span>
                          </td>
                          <td>
                            <select
                              aria-label={`Role for ${u.full_name}`}
                              value={u.role_id || ""}
                              onChange={(e) => handleUpdateTenantUser(u.id, { roleId: e.target.value })}
                            >
                              {usersData.availableRoles.map((r) => (
                                <option key={r.id} value={r.id}>{r.name}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <Badge>{u.is_active && u.membership_active ? "Active" : "Cancelled"}</Badge>
                          </td>
                          <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleDateString("en-GB") : "Never"}</td>
                          <td>
                            <Button
                              variant="secondary"
                              disabled={saving}
                              onClick={() => handleUpdateTenantUser(u.id, { isActive: !(u.is_active && u.membership_active) })}
                            >
                              {u.is_active && u.membership_active ? "Deactivate" : "Activate"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "locations" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <h3 style={{ margin: 0 }}>Workshops / Branches ({locationsData.workshops.length})</h3>
                <Button variant="primary" onClick={() => setAddBranchModal(true)}>
                  <Plus size={14} /> Add Workshop Branch
                </Button>
              </div>
              <div className="table-scroll" role="region" aria-label="Workshop branches" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">LOCATION NAME</th>
                      <th scope="col">CITY & ADDRESS</th>
                      <th scope="col">ADMINISTRATOR</th>
                      <th scope="col">STAFF</th>
                      <th scope="col">STATUS</th>
                      <th scope="col">ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locationsData.workshops.map((w) => (
                      <tr key={w.id}>
                        <td><strong>{w.name}</strong></td>
                        <td>{w.city || "—"} · {w.address || "—"}</td>
                        <td>{w.admin_name || "—"}</td>
                        <td>{w.staff_count} active</td>
                        <td><Badge>{w.is_active ? "Active" : "Cancelled"}</Badge></td>
                        <td>
                          <Button
                            variant="secondary"
                            onClick={async () => {
                              await fetchBackendApi(`platform/tenants/${id}/workshops/${w.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: !w.is_active }),
                              })
                              notify("Workshop branch updated.")
                              loadAll()
                            }}
                          >
                            {w.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3>Operational Departments ({locationsData.departments.length})</h3>
              <div className="table-scroll" role="region" aria-label="Departments" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">CODE</th>
                      <th scope="col">DEPARTMENT NAME</th>
                      <th scope="col">MEMBERS</th>
                      <th scope="col">STATUS</th>
                      <th scope="col">ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {locationsData.departments.map((d) => (
                      <tr key={d.id}>
                        <td><strong>{d.code}</strong></td>
                        <td>{d.name}</td>
                        <td>{d.member_count}</td>
                        <td><Badge>{d.is_active ? "Active" : "Cancelled"}</Badge></td>
                        <td>
                          <Button
                            variant="secondary"
                            onClick={async () => {
                              await fetchBackendApi(`platform/tenants/${id}/departments/${d.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: !d.is_active }),
                              })
                              notify("Department updated.")
                              loadAll()
                            }}
                          >
                            {d.is_active ? "Disable" : "Enable"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "subscription" && (
            <form className="form" style={{ padding: 0 }} onSubmit={(e) => handleSaveSubscription(e)}>
              {t.subscription?.warningMessage && (
                <div className="warning-box">
                  <p>{t.subscription.warningMessage}</p>
                </div>
              )}
              <div className="form-grid">
                <label>
                  Subscription Plan
                  <select value={subForm.subscriptionPlan} onChange={(e) => setSubForm({ ...subForm, subscriptionPlan: e.target.value })}>
                    <option value="starter">Starter</option>
                    <option value="standard">Standard</option>
                    <option value="enterprise">Enterprise 3S</option>
                  </select>
                </label>
                <label>
                  Subscription Status
                  <select value={subForm.subscriptionStatus} onChange={(e) => setSubForm({ ...subForm, subscriptionStatus: e.target.value })}>
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="past_due">Past Due</option>
                    <option value="expired">Expired</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label>
                  Grace Period (Days)
                  <input type="number" min={0} max={90} value={subForm.gracePeriodDays} onChange={(e) => setSubForm({ ...subForm, gracePeriodDays: Number(e.target.value) })} />
                </label>
                <label>
                  Post-Grace Restriction Policy
                  <select value={subForm.restrictedAccessPolicy} onChange={(e) => setSubForm({ ...subForm, restrictedAccessPolicy: e.target.value })}>
                    <option value="warn_only">Warn Only (Operational Access Kept)</option>
                    <option value="read_only">Read-Only After Grace</option>
                    <option value="suspended">Restrict Access After Grace</option>
                  </select>
                </label>
                <label>
                  Expiry / Renewal Date
                  <input type="date" value={subForm.subscriptionEndsAt} onChange={(e) => setSubForm({ ...subForm, subscriptionEndsAt: e.target.value })} />
                </label>
                <div>
                  <small className="muted">Grace Period End Date</small>
                  <div style={{ marginTop: "10px", fontWeight: 600 }}>
                    {t.subscription?.graceExpiresAt ? new Date(t.subscription.graceExpiresAt).toLocaleString() : "Not in past-due grace"}
                  </div>
                </div>
              </div>
              <div className="form-actions">
                <Button type="button" variant="secondary" disabled={saving} onClick={async () => {
                  await fetchBackendApi(`platform/tenants/${id}/extend-grace`, { method: "POST", body: JSON.stringify({ extraDays: 7 }) })
                  notify("Grace period extended by 7 days.")
                  loadAll()
                }}>
                  + Extend Grace (7d)
                </Button>
                <Button type="button" variant="secondary" disabled={saving} onClick={(e) => handleSaveSubscription(e as any, 30)}>
                  + Renew 30 Days
                </Button>
                <Button type="submit" variant="primary" disabled={saving}>
                  Save Subscription
                </Button>
              </div>
            </form>
          )}

          {tab === "activity" && (
            <div className="table-scroll" role="region" aria-label="Business activity history" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">TIMESTAMP</th>
                    <th scope="col">ACTION</th>
                    <th scope="col">ENTITY</th>
                    <th scope="col">ACTOR</th>
                  </tr>
                </thead>
                <tbody>
                  {activityItems.map((a) => (
                    <tr key={a.id}>
                      <td>{new Date(a.created_at).toLocaleString()}</td>
                      <td><strong>{a.action}</strong></td>
                      <td>{a.entity_type}</td>
                      <td>{a.actor_name || a.actor_email || "System"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "audit" && (
            <div className="table-scroll" role="region" aria-label="Business audit trail" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">TIMESTAMP</th>
                    <th scope="col">ACTOR</th>
                    <th scope="col">ACTION</th>
                    <th scope="col">TARGET</th>
                    <th scope="col">STATE DETAILS</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.auditTrail || []).map((a: any) => (
                    <tr key={a.id}>
                      <td>{new Date(a.created_at).toLocaleString()}</td>
                      <td>{a.actor_name || a.actor_email || "System"}</td>
                      <td><strong>{a.action}</strong></td>
                      <td>{a.entity_type}</td>
                      <td style={{ maxWidth: "360px", whiteSpace: "normal", fontFamily: "monospace", fontSize: "10px" }}>
                        {JSON.stringify(a.after_state || a.details || {})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit Business Modal */}
      {editModal && (
        <Modal title={`Edit Business — ${t.name}`} onClose={() => setEditModal(false)}>
          <form className="form" onSubmit={handleSaveBusinessInfo}>
            <div className="form-grid">
              <label>Business Name *<input required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></label>
              <label>
                Business Type
                <select value={editForm.businessType} onChange={(e) => setEditForm({ ...editForm, businessType: e.target.value })}>
                  <option value="workshop">Workshop</option>
                  <option value="dealership">Dealership</option>
                  <option value="3s_dealership">3S Dealership & ERP</option>
                  <option value="fleet">Fleet</option>
                </select>
              </label>
              <label>Country<input value={editForm.country} onChange={(e) => setEditForm({ ...editForm, country: e.target.value })} /></label>
              <label>City *<input required value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} /></label>
              <label>Email *<input type="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></label>
              <label>Phone<input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></label>
              <label>NTN<input value={editForm.ntn} onChange={(e) => setEditForm({ ...editForm, ntn: e.target.value })} /></label>
              <label>STRN<input value={editForm.strn} onChange={(e) => setEditForm({ ...editForm, strn: e.target.value })} /></label>
            </div>
            <label>Address<input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} /></label>
            <label>Administrative Notes<textarea value={editForm.configNotes} onChange={(e) => setEditForm({ ...editForm, configNotes: e.target.value })} /></label>
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setEditModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>Save Changes</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Lifecycle Modal */}
      {lifecycleModal && (
        <Modal title={`Confirm ${lifecycleModal.action.toUpperCase()} — ${t.name}`} onClose={() => setLifecycleModal(null)}>
          <div className="form">
            <p className="muted">
              All tenant work orders, customers, vehicles, financial transactions, and audit logs remain preserved.
            </p>
            {lifecycleModal.action === "suspend" && (
              <label>
                Suspension Reason *
                <input required autoFocus value={lifecycleModal.reason} onChange={(e) => setLifecycleModal({ ...lifecycleModal, reason: e.target.value })} />
              </label>
            )}
            {lifecycleModal.action === "reactivate" && (
              <label className="check-row">
                <input type="checkbox" checked={lifecycleModal.activateSub} onChange={(e) => setLifecycleModal({ ...lifecycleModal, activateSub: e.target.checked })} />
                Also mark subscription status as Active
              </label>
            )}
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setLifecycleModal(null)}>Cancel</Button>
              <Button type="button" variant="primary" disabled={saving} onClick={handleLifecycleConfirm}>Confirm</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Invite / Create User Modal */}
      {addUserModal && (
        <Modal title="Provision Business User" onClose={() => setAddUserModal(false)}>
          <form className="form" onSubmit={handleCreateUser}>
            <div className="form-grid">
              <label>Full Name *<input required value={newUserForm.fullName} onChange={(e) => setNewUserForm({ ...newUserForm, fullName: e.target.value })} /></label>
              <label>Email *<input type="email" required value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} /></label>
              <label>
                Role *
                <select value={newUserForm.roleId} onChange={(e) => setNewUserForm({ ...newUserForm, roleId: e.target.value })}>
                  {usersData.availableRoles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>
              <label>Initial Password *<input type="password" required minLength={8} value={newUserForm.password} onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })} /></label>
            </div>
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setAddUserModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>Create User</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Add Workshop Branch Modal */}
      {addBranchModal && (
        <Modal title="Add Workshop Location" onClose={() => setAddBranchModal(false)}>
          <form className="form" onSubmit={handleCreateBranch}>
            <div className="form-grid">
              <label>Branch Name *<input required value={newBranchForm.name} onChange={(e) => setNewBranchForm({ ...newBranchForm, name: e.target.value })} placeholder="North Nazimabad Service Center" /></label>
              <label>City<input value={newBranchForm.city} onChange={(e) => setNewBranchForm({ ...newBranchForm, city: e.target.value })} /></label>
              <label>Phone<input value={newBranchForm.phone} onChange={(e) => setNewBranchForm({ ...newBranchForm, phone: e.target.value })} /></label>
              <label>Email<input type="email" value={newBranchForm.email} onChange={(e) => setNewBranchForm({ ...newBranchForm, email: e.target.value })} /></label>
            </div>
            <label>Address<input value={newBranchForm.address} onChange={(e) => setNewBranchForm({ ...newBranchForm, address: e.target.value })} /></label>
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setAddBranchModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>Add Branch</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ============================================================================
// 4. Business Users (/platform/users)
// ============================================================================
export function PlatformUsersPage({ notify }: { notify: (msg: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [tenants, setTenants] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [dealershipId, setDealershipId] = useState("all")
  const [status, setStatus] = useState("all")
  const [accountType, setAccountType] = useState("all")
  const [role, setRole] = useState("all")
  const [selectedUser, setSelectedUser] = useState<any>(null)
  const [page, setPage] = useState(0)
  const limit = 25

  async function loadUsers() {
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        dealershipId,
        status,
        accountType,
        role,
        limit: String(limit),
        offset: String(page * limit),
      })
      if (search.trim()) qs.set("search", search.trim())
      const [uRes, tRes] = await Promise.all([
        fetchBackendApi<{ total: number; items: any[] }>(`platform/users?${qs.toString()}`),
        tenants.length === 0 ? fetchBackendApi<{ items: any[] }>("platform/tenants") : Promise.resolve(null),
      ])
      if (uRes) {
        setItems(uRes.items || [])
        setTotal(uRes.total || 0)
      }
      if (tRes?.items) setTenants(tRes.items)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [search, dealershipId, status, accountType, role, page])

  return (
    <>
      <PageHeading
        title="Business Users"
        description="Cross-tenant directory of platform administrators and business staff accounts."
      />
      <div className="card">
        <div className="filter-bar" style={{ flexWrap: "wrap" }}>
          <div className="table-search">
            <Search size={16} />
            <input aria-label="Search users" placeholder="Search name, email, or business..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
          </div>
          <select aria-label="Filter by account type" value={accountType} onChange={(e) => { setAccountType(e.target.value); setPage(0) }}>
            <option value="all">All Account Types</option>
            <option value="tenant">Tenant Business Users</option>
            <option value="platform">Platform Super Admins</option>
          </select>
          <select aria-label="Filter by business" value={dealershipId} onChange={(e) => { setDealershipId(e.target.value); setPage(0) }}>
            <option value="all">All Businesses</option>
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}
          </select>
          <select aria-label="Filter by user status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </select>
          <select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); setPage(0) }}>
            <option value="all">All Roles</option>
            <option value="director">Director / Owner</option>
            <option value="service_advisor">Service Advisor</option>
            <option value="technician">Technician</option>
            <option value="storekeeper">Storekeeper</option>
            <option value="cashier">Cashier</option>
            <option value="accounts_manager">Accounts Manager</option>
            <option value="salesperson">Salesperson</option>
          </select>
        </div>

        {loading ? (
          <div className="empty"><Loader2 size={24} className="animate-spin" /><p>Loading platform users...</p></div>
        ) : items.length === 0 ? (
          <div className="empty"><h3>No users match your filter</h3></div>
        ) : (
          <div className="table-scroll" role="region" aria-label="Users across businesses" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">USER</th>
                  <th scope="col">ACCOUNT BOUNDARY</th>
                  <th scope="col">ASSOCIATED BUSINESS</th>
                  <th scope="col">ROLES</th>
                  <th scope="col">STATUS</th>
                  <th scope="col">CREATED / LAST LOGIN</th>
                  <th scope="col">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => {
                  const mems = Array.isArray(u.memberships) ? u.memberships : []
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="customer-cell">
                          <Avatar name={u.full_name} />
                          <div>
                            <strong>{u.full_name}</strong>
                            <small>{u.email}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge>{u.is_platform_admin ? "Submitted" : "Confirmed"}</Badge>
                        <span className="cell-sub">{u.is_platform_admin ? "Platform Super Admin" : "Tenant Business Account"}</span>
                      </td>
                      <td>
                        {u.is_platform_admin ? (
                          <span>Global Platform Scope</span>
                        ) : mems.length > 0 ? (
                          <Link to={`/platform/businesses/${mems[0].dealershipId}`} className="record-link">
                            {mems[0].dealershipName} ({mems[0].dealershipCode})
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {u.is_platform_admin
                          ? "Platform Super Admin"
                          : mems.map((m: any) => m.roleName || m.roleCode).join(", ") || "—"}
                      </td>
                      <td><Badge>{u.is_active ? "Active" : "Cancelled"}</Badge></td>
                      <td>
                        <strong>{new Date(u.created_at).toLocaleDateString("en-GB")}</strong>
                        <span className="cell-sub">Last: {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString("en-GB") : "Never"}</span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <Button variant="secondary" onClick={() => setSelectedUser(u)}>Inspect</Button>
                          <Button
                            variant="ghost"
                            onClick={async () => {
                              try {
                                await fetchBackendApi(`platform/users/${u.id}`, {
                                  method: "PATCH",
                                  body: JSON.stringify({ isActive: !u.is_active }),
                                })
                                notify(`User ${!u.is_active ? "activated" : "deactivated"}.`)
                                loadUsers()
                              } catch (err: any) {
                                notify(err?.message || "Action denied")
                              }
                            }}
                          >
                            {u.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="table-footer">
          <span>Showing {items.length === 0 ? 0 : page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total} users</span>
          <div>
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={14} /></Button>
            <Button variant="secondary" disabled={(page + 1) * limit >= total} onClick={() => setPage((p) => p + 1)}><ChevronRight size={14} /></Button>
          </div>
        </div>
      </div>

      {selectedUser && (
        <Modal title={`User Details — ${selectedUser.full_name}`} onClose={() => setSelectedUser(null)}>
          <div className="form">
            <div className="detail-grid">
              <div><small>Full Name</small><strong>{selectedUser.full_name}</strong></div>
              <div><small>Email</small><strong>{selectedUser.email}</strong></div>
              <div><small>Security Boundary</small><strong>{selectedUser.is_platform_admin ? "Platform Super Admin" : "Tenant Business User"}</strong></div>
              <div><small>Account Status</small><strong>{selectedUser.is_active ? "Active" : "Deactivated"}</strong></div>
              <div><small>Created</small><strong>{new Date(selectedUser.created_at).toLocaleString()}</strong></div>
              <div><small>Last Login</small><strong>{selectedUser.last_login_at ? new Date(selectedUser.last_login_at).toLocaleString() : "Never"}</strong></div>
            </div>
            {(selectedUser.memberships || []).length > 0 && (
              <div>
                <h3>Associated Business Memberships</h3>
                {(selectedUser.memberships || []).map((m: any, i: number) => (
                  <div key={i} className="estimate-line" style={{ marginBottom: "8px", padding: "12px" }}>
                    <span><strong>{m.dealershipName}</strong> ({m.workshopName}) — {m.roleName}</span>
                    <Link to={`/platform/businesses/${m.dealershipId}`} className="text-link" onClick={() => setSelectedUser(null)}>
                      Open Business
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}

// ============================================================================
// 5. Tenant Activity (/platform/activity)
// ============================================================================
export function TenantActivityPage() {
  const [items, setItems] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [actions, setActions] = useState<string[]>([])
  const [actors, setActors] = useState<any[]>([])
  const [tenants, setTenants] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState("")
  const [dealershipId, setDealershipId] = useState("all")
  const [action, setAction] = useState("all")
  const [actorId, setActorId] = useState("all")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [page, setPage] = useState(0)
  const [selectedEvent, setSelectedEvent] = useState<any>(null)
  const limit = 30

  useEffect(() => {
    let mounted = true
    setLoading(true)
    const qs = new URLSearchParams({ dealershipId, action, actorId, limit: String(limit), offset: String(page * limit) })
    if (search.trim()) qs.set("search", search.trim())
    if (from) qs.set("from", from)
    if (to) qs.set("to", to)

    Promise.all([
      fetchBackendApi<any>(`platform/activity?${qs.toString()}`),
      tenants.length === 0 ? fetchBackendApi<{ items: any[] }>("platform/tenants") : Promise.resolve(null),
    ])
      .then(([res, tRes]) => {
        if (!mounted) return
        if (res) {
          setItems(res.items || [])
          setTotal(res.total || 0)
          setActions(res.availableActions || [])
          setActors(res.availableActors || [])
        }
        if (tRes?.items) setTenants(tRes.items)
      })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [search, dealershipId, action, actorId, from, to, page])

  return (
    <>
      <PageHeading
        title="Tenant Activity"
        description="Live operational and administrative events recorded across all businesses on AutoCare."
      />
      <div className="card">
        <div className="filter-bar" style={{ flexWrap: "wrap" }}>
          <div className="table-search">
            <Search size={16} />
            <input aria-label="Search activity" placeholder="Search action, entity, business, or actor..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
          </div>
          <input type="date" aria-label="From date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} />
          <input type="date" aria-label="To date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0) }} />
          <select aria-label="Filter by business" value={dealershipId} onChange={(e) => { setDealershipId(e.target.value); setPage(0) }}>
            <option value="all">All Businesses</option>
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select aria-label="Filter by action" value={action} onChange={(e) => { setAction(e.target.value); setPage(0) }}>
            <option value="all">All Actions</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select aria-label="Filter by actor" value={actorId} onChange={(e) => { setActorId(e.target.value); setPage(0) }}>
            <option value="all">All Actors</option>
            {actors.map((ac) => <option key={ac.id} value={ac.id}>{ac.full_name}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="empty"><Loader2 size={24} className="animate-spin" /><p>Loading recorded activity...</p></div>
        ) : items.length === 0 ? (
          <div className="empty"><h3>No activity events match your filter</h3></div>
        ) : (
          <div className="table-scroll" role="region" aria-label="Tenant activity stream" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">TIMESTAMP</th>
                  <th scope="col">BUSINESS</th>
                  <th scope="col">ACTION</th>
                  <th scope="col">ENTITY</th>
                  <th scope="col">ACTOR</th>
                  <th scope="col">DETAILS</th>
                </tr>
              </thead>
              <tbody>
                {items.map((ev) => (
                  <tr key={ev.id}>
                    <td>{new Date(ev.created_at).toLocaleString()}</td>
                    <td>
                      {ev.dealership_id ? (
                        <Link to={`/platform/businesses/${ev.dealership_id}`} className="record-link">
                          {ev.dealership_name || ev.dealership_code}
                        </Link>
                      ) : (
                        "Global Platform"
                      )}
                    </td>
                    <td><strong>{ev.action}</strong></td>
                    <td>{ev.entity_type}</td>
                    <td>{ev.actor_name || ev.actor_email || "System"}</td>
                    <td>
                      <Button variant="secondary" onClick={() => setSelectedEvent(ev)}>Inspect</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="table-footer">
          <span>Showing {items.length === 0 ? 0 : page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total} events</span>
          <div>
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={14} /></Button>
            <Button variant="secondary" disabled={(page + 1) * limit >= total} onClick={() => setPage((p) => p + 1)}><ChevronRight size={14} /></Button>
          </div>
        </div>
      </div>

      {selectedEvent && (
        <Modal title={`Activity Event — ${selectedEvent.action}`} onClose={() => setSelectedEvent(null)}>
          <div className="form">
            <div className="detail-grid">
              <div><small>Timestamp</small><strong>{new Date(selectedEvent.created_at).toLocaleString()}</strong></div>
              <div><small>Business</small><strong>{selectedEvent.dealership_name || "Global Platform"}</strong></div>
              <div><small>Actor</small><strong>{selectedEvent.actor_name || selectedEvent.actor_email || "System"}</strong></div>
              <div><small>Entity</small><strong>{selectedEvent.entity_type} ({selectedEvent.entity_id || "—"})</strong></div>
            </div>
            {selectedEvent.before_state && (
              <div>
                <small className="muted">Before State</small>
                <pre style={{ background: "#f7f8fa", padding: "10px", borderRadius: "7px", overflowX: "auto", fontSize: "11px" }}>
                  {JSON.stringify(selectedEvent.before_state, null, 2)}
                </pre>
              </div>
            )}
            {selectedEvent.after_state && (
              <div>
                <small className="muted">After State</small>
                <pre style={{ background: "#f7f8fa", padding: "10px", borderRadius: "7px", overflowX: "auto", fontSize: "11px" }}>
                  {JSON.stringify(selectedEvent.after_state, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
