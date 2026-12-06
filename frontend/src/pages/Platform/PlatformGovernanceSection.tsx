import React, { useEffect, useState } from "react"
import {
  AlertTriangle,
  Download,
  Plus,
  RefreshCw,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Badge, Button, CardHead, Modal, PageHeading } from "../../components/ui"

// ==========================================
// 10. Platform Roles & Permissions (/platform/roles)
// ==========================================
export function PlatformRolesPage({ notify }: { notify: (msg: string) => void }) {
  const [roles, setRoles] = useState<any[]>([])
  const [admins, setAdmins] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editingRole, setEditingRole] = useState<any>(null)
  const [form, setForm] = useState({ code: "", name: "", description: "", permissionsText: "platform:read" })

  async function loadRoles() {
    setLoading(true)
    try {
      const res = await fetchBackendApi<{ roles: any[]; administrators: any[] }>("platform/roles")
      setRoles(res?.roles || [])
      setAdmins(res?.administrators || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load platform roles")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRoles()
  }, [])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    try {
      const permissions = form.permissionsText.split(",").map((s) => s.trim()).filter(Boolean)
      await fetchBackendApi("platform/roles", {
        method: "POST",
        body: JSON.stringify({ code: form.code.trim(), name: form.name.trim(), description: form.description.trim(), permissions }),
      })
      notify("Platform role created.")
      setShowCreate(false)
      setForm({ code: "", name: "", description: "", permissionsText: "platform:read" })
      loadRoles()
    } catch (err: any) {
      notify(err?.message || "Failed to create role")
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editingRole) return
    try {
      const permissions = String(editingRole.permissionsText || "").split(",").map((s) => s.trim()).filter(Boolean)
      await fetchBackendApi(`platform/roles/${editingRole.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editingRole.name, description: editingRole.description, permissions }),
      })
      notify("Platform role updated.")
      setEditingRole(null)
      loadRoles()
    } catch (err: any) {
      notify(err?.message || "Failed to update role")
    }
  }

  return (
    <>
      <PageHeading
        title="Platform Roles & Permissions"
        description="Manage AutoCare Platform Super Admin roles separately from tenant workshop RBAC."
      >
        <Button variant="primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} /> New Platform Role
        </Button>
      </PageHeading>

      <div className="two-col">
        <div className="panel">
          <CardHead title="Platform Roles" count={roles.length} />
          {loading ? (
            <div className="muted" style={{ padding: "24px", textAlign: "center" }}>Loading roles...</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">Role</th><th scope="col">Permissions</th><th scope="col" className="text-right">Action</th></tr>
                </thead>
                <tbody>
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong> {r.is_system && <Badge>System</Badge>}
                        <div className="muted" style={{ fontSize: "11px" }}><code>{r.code}</code> · {r.description || "—"}</div>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                          {(r.permissions || []).map((p: string) => <Badge key={p}>{p}</Badge>)}
                        </div>
                      </td>
                      <td className="text-right">
                        <Button
                          variant="secondary"
                          onClick={() => setEditingRole({ ...r, permissionsText: (r.permissions || []).join(", ") })}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel">
          <CardHead title="Platform Administrators" count={admins.length} />
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th scope="col">Administrator</th><th scope="col">Status</th><th scope="col">Last Login</th></tr></thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.full_name}</strong><div className="muted" style={{ fontSize: "11px" }}>{a.email}</div></td>
                    <td><Badge>{a.is_active ? "Active" : "Inactive"}</Badge></td>
                    <td className="muted" style={{ fontSize: "11px" }}>{a.last_login_at ? new Date(a.last_login_at).toLocaleString("en-GB") : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showCreate && (
        <Modal title="Create Platform Role" onClose={() => setShowCreate(false)}>
          <form className="form" onSubmit={handleCreate}>
            <label>Role Code<input required placeholder="platform_support" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
            <label>Role Name<input required placeholder="Platform Support" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Description<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <label>Permissions (comma-separated)<input required value={form.permissionsText} onChange={(e) => setForm({ ...form, permissionsText: e.target.value })} /></label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create Role</Button>
            </div>
          </form>
        </Modal>
      )}

      {editingRole && (
        <Modal title={`Edit Role: ${editingRole.name}`} onClose={() => setEditingRole(null)}>
          <form className="form" onSubmit={handleSaveEdit}>
            <label>Role Name<input required value={editingRole.name} onChange={(e) => setEditingRole({ ...editingRole, name: e.target.value })} /></label>
            <label>Description<input value={editingRole.description || ""} onChange={(e) => setEditingRole({ ...editingRole, description: e.target.value })} /></label>
            <label>Permissions (comma-separated)<input required value={editingRole.permissionsText} onChange={(e) => setEditingRole({ ...editingRole, permissionsText: e.target.value })} /></label>
            {editingRole.code === "platform_super_admin" && (
              <p className="muted" style={{ fontSize: "11px" }}>Critical protection: `platform_super_admin` must retain `platform:*`.</p>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setEditingRole(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Role</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ==========================================
// 11. Plans & Subscriptions (/platform/subscriptions)
// ==========================================
export function PlatformSubscriptionsPage({ notify }: { notify: (msg: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [history, setHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")
  const [editing, setEditing] = useState<any>(null)

  async function loadSubs() {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set("search", search.trim())
      if (status !== "all") qs.set("status", status)
      const res = await fetchBackendApi<{ items: any[]; history: any[] }>(`platform/subscriptions?${qs.toString()}`)
      setItems(res?.items || [])
      setHistory(res?.history || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load subscriptions")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSubs()
  }, [search, status])

  async function saveSubscription(e: React.FormEvent) {
    e.preventDefault()
    if (!editing) return
    try {
      await fetchBackendApi(`platform/subscriptions/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          subscriptionPlan: editing.subscription_plan,
          subscriptionStatus: editing.subscription_status,
          gracePeriodDays: Number(editing.grace_period_days || 7),
          restrictedAccessPolicy: editing.restricted_access_policy,
          subscriptionEndsAt: editing.subscription_ends_at || null,
        }),
      })
      notify("Subscription updated.")
      setEditing(null)
      loadSubs()
    } catch (err: any) {
      notify(err?.message || "Failed to update subscription")
    }
  }

  async function extendGrace(id: string) {
    try {
      await fetchBackendApi(`platform/tenants/${id}/extend-grace`, {
        method: "POST",
        body: JSON.stringify({ extraDays: 7 }),
      })
      notify("Grace period extended by 7 days.")
      loadSubs()
    } catch (err: any) {
      notify(err?.message || "Failed to extend grace period")
    }
  }

  return (
    <>
      <PageHeading
        title="Plans & Subscriptions"
        description="Manage tenant subscription plans, trial windows, past-due 7-day grace periods, and access policies."
      >
        <Button variant="secondary" onClick={loadSubs}><RefreshCw size={14} /> Refresh</Button>
      </PageHeading>

      <div className="panel" style={{ marginBottom: "14px" }}>
        <div className="filter-bar">
          <input placeholder="Search business or code..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ minWidth: "240px" }} />
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
            <option value="past_due">Past Due</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading ? (
          <div className="muted" style={{ padding: "30px", textAlign: "center" }}>Loading subscriptions...</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Business</th>
                  <th scope="col">Edition</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Status</th>
                  <th scope="col">Grace / Policy</th>
                  <th scope="col">Expiry</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong> <span className="muted">({s.code})</span></td>
                    <td>{s.edition_name || "—"}</td>
                    <td>{s.subscription_plan || "standard"}</td>
                    <td><Badge>{s.subscription_status}</Badge></td>
                    <td style={{ fontSize: "12px" }}>{s.grace_period_days || 7}d · {s.restricted_access_policy || "read_only"}</td>
                    <td className="muted" style={{ fontSize: "11px" }}>
                      {s.subscription_ends_at ? new Date(s.subscription_ends_at).toLocaleDateString("en-GB") : "No expiry"}
                    </td>
                    <td className="text-right">
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <Button variant="secondary" onClick={() => setEditing({ ...s })}>Manage</Button>
                        {s.subscription_status === "past_due" && (
                          <Button variant="ghost" onClick={() => extendGrace(s.id)}>+7d Grace</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <CardHead title="Subscription Change History" count={history.length} />
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th scope="col">Timestamp</th><th scope="col">Business</th><th scope="col">Action</th><th scope="col">Actor</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="muted" style={{ fontSize: "11px" }}>{new Date(h.created_at).toLocaleString("en-GB")}</td>
                  <td>{h.dealership_name ? `${h.dealership_name} (${h.dealership_code})` : "—"}</td>
                  <td><Badge>{h.action}</Badge></td>
                  <td>{h.actor_name || "System"}</td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr><td colSpan={4} className="muted" style={{ textAlign: "center" }}>No subscription history recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal title={`Manage Subscription: ${editing.name}`} onClose={() => setEditing(null)}>
          <form className="form" onSubmit={saveSubscription}>
            <label>
              Subscription Plan
              <input value={editing.subscription_plan || "standard"} onChange={(e) => setEditing({ ...editing, subscription_plan: e.target.value })} />
            </label>
            <label>
              Subscription Status
              <select value={editing.subscription_status} onChange={(e) => setEditing({ ...editing, subscription_status: e.target.value })}>
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="past_due">Past Due</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label>
              Grace Period (Days)
              <input type="number" min={1} max={90} value={editing.grace_period_days || 7} onChange={(e) => setEditing({ ...editing, grace_period_days: e.target.value })} />
            </label>
            <label>
              Restricted Access Policy
              <select value={editing.restricted_access_policy || "read_only"} onChange={(e) => setEditing({ ...editing, restricted_access_policy: e.target.value })}>
                <option value="read_only">Read Only</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Subscription</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ==========================================
// 12. Usage & Analytics (/platform/usage)
// ==========================================
export function PlatformUsagePage({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [edition, setEdition] = useState("all")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")

  async function loadUsage() {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (edition !== "all") qs.set("edition", edition)
      if (from) qs.set("from", from)
      if (to) qs.set("to", to)
      const res = await fetchBackendApi<any>(`platform/usage?${qs.toString()}`)
      setData(res)
    } catch (err: any) {
      notify(err?.message || "Failed to load usage analytics")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsage()
  }, [edition, from, to])

  function exportCsv() {
    if (!data?.items?.length) return
    const headers = ["Code", "Name", "Edition", "Status", "Users", "Locations", "Modules", "Bookings", "WorkOrders", "Invoices", "SalesBookings", "StorageBytes", "AuditEvents"]
    const rows = data.items.map((r: any) =>
      [r.code, r.name, r.edition_name, r.status, r.active_users, r.location_count, r.enabled_modules_count, r.bookings_count, r.work_orders_count, r.invoices_count, r.sales_bookings_count, r.document_storage_bytes, r.audit_events_count].join(",")
    )
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `autocare-usage-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    notify("Usage report exported as CSV.")
  }

  const s = data?.summary || {}

  return (
    <>
      <PageHeading
        title="Usage & Analytics"
        description="Real PostgreSQL tenant adoption, user counts, transaction volumes, and document storage usage."
      >
        <Button variant="secondary" onClick={exportCsv} disabled={!data?.items?.length}>
          <Download size={14} /> Export CSV
        </Button>
      </PageHeading>

      <div className="panel" style={{ marginBottom: "14px" }}>
        <div className="filter-bar">
          <select value={edition} onChange={(e) => setEdition(e.target.value)}>
            <option value="all">All Editions</option>
            <option value="erp">AutoCare ERP</option>
            <option value="workshop">AutoCare Workshop</option>
            <option value="dealer">AutoCare Dealer</option>
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>
      </div>

      {data?.unavailableMetrics?.length > 0 && (
        <div className="panel" style={{ marginBottom: "14px", background: "#fffbeb", borderColor: "#fde68a", fontSize: "12px" }}>
          <strong>Telemetry Disclosure:</strong> {data.unavailableMetrics[0].reason}
        </div>
      )}

      <div className="kpi-grid" style={{ marginBottom: "14px" }}>
        <div className="kpi-card"><span className="kpi-label">Active Businesses</span><strong className="kpi-value">{s.activeBusinesses ?? 0}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Active Tenant Users</span><strong className="kpi-value">{s.totalUsers ?? 0}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Total Locations</span><strong className="kpi-value">{s.totalLocations ?? 0}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Tracked Transactions</span><strong className="kpi-value">{s.totalTransactions ?? 0}</strong></div>
      </div>

      <div className="panel">
        {loading ? (
          <div className="muted" style={{ padding: "30px", textAlign: "center" }}>Loading usage metrics...</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Business</th>
                  <th scope="col">Edition</th>
                  <th scope="col">Users</th>
                  <th scope="col">Locations</th>
                  <th scope="col">Modules</th>
                  <th scope="col">Work Orders</th>
                  <th scope="col">Invoices</th>
                  <th scope="col">Sales</th>
                  <th scope="col">Storage</th>
                  <th scope="col">Audit Events</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items || []).map((r: any) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong> <span className="muted">({r.code})</span></td>
                    <td>{r.edition_name || "—"}</td>
                    <td>{r.active_users}</td>
                    <td>{r.location_count}</td>
                    <td>{r.enabled_modules_count}</td>
                    <td>{r.work_orders_count}</td>
                    <td>{r.invoices_count}</td>
                    <td>{r.sales_bookings_count}</td>
                    <td>{(Number(r.document_storage_bytes || 0) / 1024).toFixed(1)} KB</td>
                    <td>{r.audit_events_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

// ==========================================
// 13. Backups & Data Management (/platform/backups)
// ==========================================
export function PlatformBackupsPage({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null)
  const [selectedTenant, setSelectedTenant] = useState("")
  const [exporting, setExporting] = useState(false)

  async function loadBackups() {
    try {
      const res = await fetchBackendApi<any>("platform/backups")
      setData(res)
      if (!selectedTenant && res?.tenants?.length > 0) setSelectedTenant(res.tenants[0].id)
    } catch (err: any) {
      notify(err?.message || "Failed to load backup status")
    }
  }

  useEffect(() => {
    loadBackups()
  }, [])

  async function handleTenantExport() {
    if (!selectedTenant) return
    setExporting(true)
    try {
      const res = await fetchBackendApi<any>(`platform/backups/tenant-export/${selectedTenant}`, { method: "POST" })
      const blob = new Blob([JSON.stringify(res.snapshot, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `tenant-snapshot-${res.snapshot?.tenant?.code || selectedTenant}.json`
      a.click()
      URL.revokeObjectURL(url)
      notify("Audited tenant JSON snapshot exported.")
      loadBackups()
    } catch (err: any) {
      notify(err?.message || "Failed to export tenant snapshot")
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Backups & Data Management"
        description="Audited tenant-scoped data exports and infrastructure backup status."
      />

      <div className="panel" style={{ marginBottom: "14px", background: "#fffbeb", borderColor: "#fde68a" }}>
        <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
          <AlertTriangle size={18} color="#b45309" style={{ flexShrink: 0, marginTop: "2px" }} />
          <div style={{ fontSize: "12px" }}>
            <strong>Full-Cluster Backup & Automated Restore Not Configured:</strong>{" "}
            {data?.infrastructure?.documentation ||
              "Automated pg_dump archiving to S3/GCS and automated point-in-time restore are not configured in this environment. Audited tenant-scoped JSON snapshot exports are supported below."}
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: "14px" }}>
        <CardHead title="Export Audited Tenant Snapshot (JSON)" />
        <div className="filter-bar">
          <select value={selectedTenant} onChange={(e) => setSelectedTenant(e.target.value)} style={{ minWidth: "280px" }}>
            {(data?.tenants || []).map((t: any) => (
              <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
            ))}
          </select>
          <Button variant="primary" onClick={handleTenantExport} disabled={exporting || !selectedTenant}>
            <Download size={14} /> {exporting ? "Exporting..." : "Export Tenant Snapshot"}
          </Button>
        </div>
      </div>

      <div className="panel">
        <CardHead title="Export & Backup History" />
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th scope="col">Timestamp</th><th scope="col">Type</th><th scope="col">Business</th><th scope="col">Size</th><th scope="col">Status</th><th scope="col">Initiated By</th></tr>
            </thead>
            <tbody>
              {(data?.backups || []).map((b: any) => (
                <tr key={b.id}>
                  <td className="muted" style={{ fontSize: "11px" }}>{new Date(b.created_at).toLocaleString("en-GB")}</td>
                  <td><code>{b.backup_type}</code></td>
                  <td>{b.dealership_name ? `${b.dealership_name} (${b.dealership_code})` : "Platform"}</td>
                  <td>{b.size_bytes ? `${(Number(b.size_bytes) / 1024).toFixed(1)} KB` : "—"}</td>
                  <td><Badge>{b.status}</Badge></td>
                  <td>{b.initiated_by_name || "System"}</td>
                </tr>
              ))}
              {(data?.backups || []).length === 0 && (
                <tr><td colSpan={6} className="muted" style={{ textAlign: "center" }}>No exports recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ==========================================
// 14. Platform Audit Logs (/platform/audit-logs)
// ==========================================
export function PlatformAuditLogsPage({ notify }: { notify: (msg: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [action, setAction] = useState("all")
  const [actions, setActions] = useState<string[]>([])
  const [offset, setOffset] = useState(0)
  const [inspectItem, setInspectItem] = useState<any>(null)
  const limit = 30

  async function loadLogs() {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) })
      if (search.trim()) qs.set("search", search.trim())
      if (action !== "all") qs.set("action", action)
      const res = await fetchBackendApi<any>(`platform/audit-logs?${qs.toString()}`)
      setItems(res?.items || [])
      setTotal(res?.total || 0)
      setActions(res?.availableActions || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load platform audit logs")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLogs()
  }, [search, action, offset])

  return (
    <>
      <PageHeading
        title="Platform Audit Logs"
        description="Immutable platform-level administrative audit trail (isolated from workshop-only operational logs)."
      >
        <Button variant="secondary" onClick={loadLogs}><RefreshCw size={14} /> Refresh</Button>
      </PageHeading>

      <div className="panel">
        <div className="filter-bar">
          <input placeholder="Search action, entity, actor..." value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0) }} style={{ minWidth: "240px" }} />
          <select value={action} onChange={(e) => { setAction(e.target.value); setOffset(0) }}>
            <option value="all">All Platform Actions</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="muted" style={{ padding: "30px", textAlign: "center" }}>Loading audit logs...</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th scope="col">Timestamp</th><th scope="col">Action</th><th scope="col">Actor</th><th scope="col">Target Business</th><th scope="col">Entity</th><th scope="col" className="text-right">Inspect</th></tr>
              </thead>
              <tbody>
                {items.map((l) => (
                  <tr key={l.id}>
                    <td className="muted" style={{ fontSize: "11px" }}>{new Date(l.created_at).toLocaleString("en-GB")}</td>
                    <td><Badge>{l.action}</Badge></td>
                    <td>{l.actor_name || l.actor_email || "System"}</td>
                    <td>{l.dealership_name ? `${l.dealership_name} (${l.dealership_code})` : "Global Platform"}</td>
                    <td className="muted" style={{ fontSize: "11px" }}>{l.entity_type}</td>
                    <td className="text-right"><Button variant="ghost" onClick={() => setInspectItem(l)}>Details</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "12px", fontSize: "12px" }}>
          <span className="muted">Showing {items.length} of {total} platform audit record(s)</span>
          <div style={{ display: "flex", gap: "8px" }}>
            <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Button>
            <Button variant="secondary" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>Next</Button>
          </div>
        </div>
      </div>

      {inspectItem && (
        <Modal title={`Audit Event: ${inspectItem.action}`} onClose={() => setInspectItem(null)}>
          <div className="form" style={{ fontSize: "12px" }}>
            <div><strong>Actor:</strong> {inspectItem.actor_name || inspectItem.actor_email || "System"}</div>
            <div><strong>Timestamp:</strong> {new Date(inspectItem.created_at).toLocaleString("en-GB")}</div>
            <div><strong>Before State:</strong><pre style={{ background: "#f7f8fa", padding: "10px", borderRadius: "8px", overflow: "auto" }}>{JSON.stringify(inspectItem.before_state || {}, null, 2)}</pre></div>
            <div><strong>After State:</strong><pre style={{ background: "#f7f8fa", padding: "10px", borderRadius: "8px", overflow: "auto" }}>{JSON.stringify(inspectItem.after_state || {}, null, 2)}</pre></div>
          </div>
        </Modal>
      )}
    </>
  )
}

// ==========================================
// 15. Global Platform Settings (/platform/settings)
// ==========================================
export function PlatformSettingsPage({ notify }: { notify: (msg: string) => void }) {
  const [section, setSection] = useState<"general" | "tenant_defaults" | "security" | "notifications">("general")
  const [settings, setSettings] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  async function loadSettings() {
    setLoading(true)
    try {
      const res = await fetchBackendApi<{ settings: Record<string, any> }>("platform/settings")
      setSettings(res?.settings || {})
    } catch (err: any) {
      notify(err?.message || "Failed to load platform settings")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  async function saveSection(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await fetchBackendApi(`platform/settings/${section}`, {
        method: "PUT",
        body: JSON.stringify({ value: settings[section] || {} }),
      })
      notify(`Saved '${section}' platform settings.`)
      loadSettings()
    } catch (err: any) {
      notify(err?.message || "Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const cur = settings[section] || {}
  const updateField = (k: string, v: any) => setSettings((prev) => ({ ...prev, [section]: { ...(prev[section] || {}), [k]: v } }))

  return (
    <>
      <PageHeading
        title="Global Platform Settings"
        description="Configure AutoCare platform branding, tenant onboarding defaults, security policies, and notification preferences."
      />

      {loading ? (
        <div className="panel muted" style={{ padding: "30px", textAlign: "center" }}>Loading settings...</div>
      ) : (
        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Platform settings sections">
            {(
              [
                ["general", "General"],
                ["tenant_defaults", "Tenant Defaults"],
                ["security", "Security"],
                ["notifications", "Notifications"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={section === k ? "active" : ""}
                onClick={() => setSection(k)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="panel">
            <form className="form" onSubmit={saveSection}>
              {section === "general" && (
                <>
                  <CardHead title="General Platform Settings" />
                  <label>Platform Name<input value={cur.platformName || "AutoCare ERP"} onChange={(e) => updateField("platformName", e.target.value)} /></label>
                  <label>Support Email<input type="email" value={cur.supportEmail || ""} onChange={(e) => updateField("supportEmail", e.target.value)} /></label>
                  <label>Default Timezone<input value={cur.defaultTimezone || "Asia/Karachi"} onChange={(e) => updateField("defaultTimezone", e.target.value)} /></label>
                </>
              )}
              {section === "tenant_defaults" && (
                <>
                  <CardHead title="Tenant Onboarding Defaults" />
                  <label>Default Edition Key<input value={cur.defaultEditionKey || "workshop"} onChange={(e) => updateField("defaultEditionKey", e.target.value)} /></label>
                  <label>Default Trial Days<input type="number" value={cur.defaultTrialDays ?? 14} onChange={(e) => updateField("defaultTrialDays", Number(e.target.value))} /></label>
                  <label>Default Grace Period Days<input type="number" value={cur.defaultGracePeriodDays ?? 7} onChange={(e) => updateField("defaultGracePeriodDays", Number(e.target.value))} /></label>
                </>
              )}
              {section === "security" && (
                <>
                  <CardHead title="Platform Security Policies" />
                  <label>Idle Timeout (Minutes)<input type="number" value={cur.idleTimeoutMinutes ?? 30} onChange={(e) => updateField("idleTimeoutMinutes", Number(e.target.value))} /></label>
                  <label>Max Failed Login Attempts<input type="number" value={cur.maxFailedLogins ?? 5} onChange={(e) => updateField("maxFailedLogins", Number(e.target.value))} /></label>
                </>
              )}
              {section === "notifications" && (
                <>
                  <CardHead title="Platform Notifications" />
                  <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <input type="checkbox" checked={Boolean(cur.alertOnPastDue ?? true)} onChange={(e) => updateField("alertOnPastDue", e.target.checked)} />
                    Alert Super Admins on Past-Due Subscriptions
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <input type="checkbox" checked={Boolean(cur.alertOnTenantSuspension ?? true)} onChange={(e) => updateField("alertOnTenantSuspension", e.target.checked)} />
                    Alert Super Admins on Tenant Suspension
                  </label>
                </>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "10px" }}>
                <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving..." : "Save Settings"}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
