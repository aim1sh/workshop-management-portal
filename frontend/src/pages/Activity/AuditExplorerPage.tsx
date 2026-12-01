import { useEffect, useState } from "react"
import {
  Search,
  ShieldAlert,
  Eye,
  CheckCircle2,
  XCircle,
  RotateCw,
  Download,
} from "lucide-react"
import { Badge, Button, Modal, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface AuditRecord {
  id: string
  dealership_id: string
  department_code: string
  user_id: string
  actor_name?: string
  actor_email?: string
  action: string
  entity_type: string
  entity_id: string
  before_state?: any
  after_state?: any
  metadata?: any
  ip_address?: string
  created_at: string
}

export function AuditExplorerPage() {
  const [logs, setLogs] = useState<AuditRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [search, setSearch] = useState("")
  const [selectedDept, setSelectedDept] = useState("ALL")
  const [selectedAction, setSelectedAction] = useState("ALL")

  // Selected Log Modal
  const [selectedLog, setSelectedLog] = useState<AuditRecord | null>(null)

  const loadAuditLogs = async () => {
    try {
      setLoading(true)
      setLoadError("")
      let url = "activity/audit-trail?limit=150"
      if (selectedDept !== "ALL") url += `&department=${selectedDept}`
      if (selectedAction !== "ALL") url += `&action=${selectedAction}`

      const data = await fetchBackendApi<{ total?: number; items: any[] }>(url)
      const rawItems = Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : [])
      setLogs(rawItems.map((item) => ({
        id: item.id,
        action: item.action,
        dealership_id: item.dealership_id || "",
        user_id: item.user_id || "",
        entity_type: item.entityType || item.entity_type,
        entity_id: item.entityId || item.entity_id,
        department_code: item.departmentCode || item.department_code || "DEP-ACC",
        actor_name: item.actor?.name || item.actor_name || "System User",
        actor_email: item.actor?.email || item.actor_email || "",
        created_at: item.createdAt || item.created_at,
        ip_address: item.ipAddress || item.ip_address,
        before_state: item.beforeState || item.before_state,
        after_state: item.afterState || item.after_state,
        metadata: item.metadata,
      })))
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Audit history could not be loaded.")
    } finally {
      setLoading(false)
    }
  }

  const exportCsv = () => {
    if (filteredLogs.length === 0) return
    const headers = [
      "ID",
      "Timestamp",
      "Department",
      "User / Actor",
      "Email / ID",
      "Action",
      "Entity Type",
      "Entity ID",
      "Before State",
      "After State",
      "IP Address",
    ]
    const escape = (val: any) => {
      if (val === null || val === undefined) return '""'
      const str = typeof val === "object" ? JSON.stringify(val) : String(val)
      return `"${str.replace(/"/g, '""')}"`
    }
    const rows = filteredLogs.map((log) => [
      escape(log.id),
      escape(log.created_at),
      escape(log.department_code),
      escape(log.actor_name || "System"),
      escape(log.actor_email || log.user_id),
      escape(log.action),
      escape(log.entity_type),
      escape(log.entity_id),
      escape(log.before_state),
      escape(log.after_state),
      escape(log.ip_address),
    ])
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n")
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = `audit-trail-${new Date().toISOString().split("T")[0]}.csv`
    link.click()
  }

  useEffect(() => {
    loadAuditLogs()
  }, [selectedDept, selectedAction])

  const filteredLogs = logs.filter((log) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      (log.action && log.action.toLowerCase().includes(q)) ||
      (log.entity_type && log.entity_type.toLowerCase().includes(q)) ||
      (log.actor_name && log.actor_name.toLowerCase().includes(q)) ||
      (log.actor_email && log.actor_email.toLowerCase().includes(q)) ||
      (log.entity_id && log.entity_id.toLowerCase().includes(q))
    )
  })

  const departments = [
    { code: "ALL", name: "All Departments" },
    { code: "DEP-SLS", name: "Vehicle Sales (DEP-SLS)" },
    { code: "DEP-MEC", name: "Mechanical Workshop (DEP-MEC)" },
    { code: "DEP-BNP", name: "Body & Paint (DEP-BNP)" },
    { code: "DEP-PRT", name: "Spare Parts (DEP-PRT)" },
    { code: "DEP-ACC", name: "Accounts & Finance (DEP-ACC)" },
  ]

  const actions = [
    { code: "ALL", name: "All Actions" },
    { code: "LOGIN", name: "User Sign-In" },
    { code: "LOGOUT", name: "User Sign-Out" },
    { code: "PAGE_VIEW", name: "Page View" },
    { code: "ACCESS_DENIED", name: "Access Denied (403)" },
    { code: "INVOICE_CREATED", name: "Invoice Created" },
    { code: "INVOICE_VOIDED", name: "Invoice Voided" },
    { code: "COLLECT_PAYMENT", name: "Payment Recorded" },
    { code: "EXPENSE_RECORDED", name: "Expense Recorded" },
    { code: "EXPENSE_REVERSED", name: "Expense Reversed" },
    { code: "BOOKING_CREATED", name: "Booking Created" },
    { code: "TRANSITION_WORK_ORDER", name: "Work Order Transition" },
    { code: "WORK_ORDER_STATUS_CHANGED", name: "Work Order Status Changed" },
    { code: "DOCUMENT_UPLOADED", name: "Document Uploaded" },
    { code: "DOCUMENT_DOWNLOADED", name: "Document Downloaded" },
    { code: "DOCUMENT_ACCESS_DENIED", name: "Document Access Denied" },
    { code: "CASHIER_SESSION_OPENED", name: "Cashier Session Opened" },
    { code: "CASHIER_SESSION_CLOSED", name: "Cashier Session Closed" },
    { code: "CASHIER_PAYMENT_POSTED", name: "Cashier Payment Posted" },
    { code: "CASHIER_REFUND_COMPLETED", name: "Cashier Refund Completed" },
    { code: "CASHIER_REVERSAL_COMPLETED", name: "Cashier Reversal Completed" },
    { code: "APPROVAL_REQUESTED", name: "Approval Requested" },
    { code: "APPROVAL_APPROVED", name: "Approval Approved" },
    { code: "APPROVAL_REJECTED", name: "Approval Rejected" },
  ]

  return (
    <>
      <PageHeading
        title="Immutable Audit Trail & Forensics"
        description="Engine-level append-only PostgreSQL ledger with trigger-protected immutability and visual before-and-after diffs."
      >
        <Button onClick={exportCsv}>
          <Download size={15} />
          Export (CSV)
        </Button>
        <Button variant="secondary" onClick={loadAuditLogs}>
          <RotateCw size={15} />
          Refresh Trail
        </Button>
      </PageHeading>
      {loadError && <p role="alert">{loadError}</p>}

      {/* Compliance Notice Banner in System Style */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "14px 18px",
          background: "var(--orange-bg)",
          border: "1px solid #f6e0d3",
          borderRadius: "var(--radius)",
          fontSize: "11px",
          color: "#846c5b",
          marginBottom: "18px",
          lineHeight: "1.6",
        }}
      >
        <ShieldAlert size={18} style={{ color: "var(--brand)", flexShrink: 0 }} />
        <div>
          <strong style={{ color: "#665042" }}>PostgreSQL Anti-Tamper Enforcement:</strong> Audit records cannot be modified or deleted by any user or administrator. Database trigger <code style={{ fontFamily: "monospace", background: "#fae7da", padding: "1px 5px", borderRadius: "4px" }}>trg_audit_log_immutable</code> will abort any direct SQL modification.
        </div>
      </div>

      {/* Main Card with Filter Bar and Table */}
      <div className="card">
        <div className="filter-bar">
          <div className="table-search">
            <Search size={16} />
            <input
              placeholder="Search audit trail by action, actor, or entity UUID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
          >
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={selectedAction}
            onChange={(e) => setSelectedAction(e.target.value)}
          >
            {actions.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>TIMESTAMP</th>
                <th>DEPARTMENT</th>
                <th>ACTOR / USER</th>
                <th>ACTION</th>
                <th>TARGET ENTITY</th>
                <th style={{ textAlign: "right" }}>INSPECTION</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    Retrieving immutable forensic records...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    No audit events found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const date = new Date(log.created_at)
                  const formattedDate = date.toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                  const formattedTime = date.toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })

                  return (
                    <tr
                      key={log.id}
                      className="interactive-row"
                      onClick={() => setSelectedLog(log)}
                    >
                      <td>
                        <span className="time-cell">
                          {formattedTime}
                          <small>{formattedDate}</small>
                        </span>
                      </td>
                      <td>
                        <span className="plate">
                          {log.department_code || "DEP-MEC"}
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: "#434b59", display: "block" }}>
                          {log.actor_name || "System"}
                        </strong>
                        <small style={{ color: "var(--muted)", fontFamily: "monospace" }}>
                          {log.actor_email || log.user_id?.slice(0, 8) || "SYSTEM"}
                        </small>
                      </td>
                      <td>
                        <Badge>{log.action}</Badge>
                      </td>
                      <td>
                        <strong style={{ fontFamily: "monospace", fontSize: "11px", color: "#555f6d", display: "block" }}>
                          {log.entity_type}
                        </strong>
                        {log.entity_id && (
                          <small style={{ color: "var(--muted)", fontFamily: "monospace" }}>
                            {log.entity_id.slice(0, 8)}...
                          </small>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <Button
                          variant="ghost"
                          style={{ padding: "4px 8px", minHeight: "26px", fontSize: "10px", color: "var(--brand)" }}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedLog(log)
                          }}
                        >
                          <Eye size={12} />
                          Diff
                        </Button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* JSON Diff Inspector Modal */}
      {selectedLog && (
        <Modal
          title={`Audit Record: ${selectedLog.action}`}
          onClose={() => setSelectedLog(null)}
        >
          <div style={{ padding: "20px 25px" }}>
            {/* Header Details */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                padding: "14px 16px",
                background: "#fafbfc",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                fontSize: "11px",
                marginBottom: "18px",
              }}
            >
              <div>
                <span style={{ color: "var(--muted)", display: "block" }}>Event Record ID:</span>
                <strong style={{ fontFamily: "monospace", color: "#434b59" }}>{selectedLog.id}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)", display: "block" }}>Timestamp:</span>
                <strong style={{ fontFamily: "monospace", color: "#434b59" }}>
                  {new Date(selectedLog.created_at).toISOString()}
                </strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)", display: "block" }}>Actor / User:</span>
                <strong style={{ color: "#434b59" }}>
                  {selectedLog.actor_name || "System"} ({selectedLog.actor_email || selectedLog.user_id})
                </strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)", display: "block" }}>Target Entity:</span>
                <strong style={{ fontFamily: "monospace", color: "#434b59" }}>
                  {selectedLog.entity_type} ({selectedLog.entity_id || "N/A"})
                </strong>
              </div>
            </div>

            {/* Before vs After Diff View */}
            {(selectedLog.before_state || selectedLog.after_state) && (
              <div style={{ marginBottom: "18px" }}>
                <h3 style={{ fontSize: "12px", color: "#657182", marginBottom: "10px" }}>
                  State Mutation Comparison
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div
                    style={{
                      border: "1px solid #fbd3d3",
                      background: "#fdf0ef",
                      borderRadius: "7px",
                      padding: "12px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 650, color: "var(--red)", marginBottom: "8px" }}>
                      <XCircle size={14} /> Before State (Previous)
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: "8px",
                        background: "#fff",
                        border: "1px solid #f9dcdc",
                        borderRadius: "5px",
                        fontSize: "10px",
                        fontFamily: "monospace",
                        color: "#555f6d",
                        overflowX: "auto",
                      }}
                    >
                      {JSON.stringify(selectedLog.before_state, null, 2) || "None (Initial Creation)"}
                    </pre>
                  </div>

                  <div
                    style={{
                      border: "1px solid #cbe9d7",
                      background: "#edf7f1",
                      borderRadius: "7px",
                      padding: "12px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 650, color: "var(--green)", marginBottom: "8px" }}>
                      <CheckCircle2 size={14} /> After State (Current)
                    </div>
                    <pre
                      style={{
                        margin: 0,
                        padding: "8px",
                        background: "#fff",
                        border: "1px solid #d4ede0",
                        borderRadius: "5px",
                        fontSize: "10px",
                        fontFamily: "monospace",
                        color: "#555f6d",
                        overflowX: "auto",
                      }}
                    >
                      {JSON.stringify(selectedLog.after_state, null, 2) || "None (Purged)"}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* Metadata Inspector */}
            {selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 && (
              <div>
                <h3 style={{ fontSize: "12px", color: "#657182", marginBottom: "10px" }}>
                  Event Context & Metadata
                </h3>
                <pre
                  style={{
                    margin: 0,
                    padding: "12px",
                    background: "#f7f8fa",
                    border: "1px solid var(--border)",
                    borderRadius: "7px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    color: "#505560",
                    overflowX: "auto",
                  }}
                >
                  {JSON.stringify(selectedLog.metadata, null, 2)}
                </pre>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px" }}>
              <Button variant="primary" onClick={() => setSelectedLog(null)}>
                Close Inspector
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

export default AuditExplorerPage
