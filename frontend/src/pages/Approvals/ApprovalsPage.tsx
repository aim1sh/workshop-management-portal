import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  ShieldCheck,
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  User,
  RotateCw,
} from "lucide-react"
import { Badge, Button, Modal, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface ApprovalItem {
  id: string
  dealership_id: string
  department_code: string
  approval_category: string
  reference_type: string
  reference_id: string
  requested_by: string
  requester_name?: string
  requester_email?: string
  requested_amount: number | string
  details_json: any
  status: "pending" | "approved" | "rejected"
  decided_by?: string
  decider_name?: string
  decided_at?: string
  decision_reason?: string
  created_at: string
}

export function ApprovalsPage({ notify, userId, canDecide }: { notify: (msg: string) => void; userId?: string; canDecide: boolean }) {
  const [params] = useSearchParams()
  const [approvals, setApprovals] = useState<ApprovalItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState("pending")
  const [categoryFilter, setCategoryFilter] = useState(params.get("category") || "ALL")

  // Decision Modal
  const [selectedApproval, setSelectedApproval] = useState<ApprovalItem | null>(null)
  const [decisionType, setDecisionType] = useState<"approved" | "rejected">("approved")
  const [decisionReason, setDecisionReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  const loadApprovals = async () => {
    try {
      setLoading(true)
      let url = "/approvals?"
      if (statusFilter !== "ALL") url += `status=${statusFilter}&`
      if (categoryFilter !== "ALL") url += `category=${categoryFilter}&`

      const res = await fetchBackendApi<{ total?: number; items: ApprovalItem[] }>(url)
      setApprovals(res?.items || [])
    } catch (err) {
      console.error("Failed to load approvals:", err)
      notify("Failed to retrieve operational approval requests.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadApprovals()
  }, [statusFilter, categoryFilter])

  const openDecisionModal = (approval: ApprovalItem, type: "approved" | "rejected") => {
    setSelectedApproval(approval)
    setDecisionType(type)
    setDecisionReason("")
    setErrorMessage("")
  }

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedApproval) return

    if (decisionReason.trim().length < 10) {
      setErrorMessage("Decision justification remarks must be at least 10 characters.")
      return
    }

    setSubmitting(true)
    setErrorMessage("")

    try {
      await fetchBackendApi(`/approvals/${selectedApproval.id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision: decisionType,
          reason: decisionReason.trim(),
        }),
      })

      notify(`Approval request ${decisionType.toUpperCase()} successfully.`)
      setSelectedApproval(null)
      await loadApprovals()
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const formatCurrency = (val: number | string) => {
    const num = Number(val || 0)
    return `Rs. ${num.toLocaleString()}`
  }

  const categories = [
    { code: "ALL", label: "All Categories" },
    { code: "discount", label: "Discount Authorization" },
    { code: "reversal", label: "Payment Reversal" },
    { code: "refund", label: "Payment Refund" },
    { code: "cash_in", label: "Cash In" },
    { code: "cash_out", label: "Cash Out" },
    { code: "cash_discrepancy", label: "Drawer Discrepancy" },
    { code: "cancellation", label: "Order Cancellation" },
    { code: "write_off", label: "Inventory Write-Off" },
    { code: "credit_limit", label: "Credit Limit Override" },
  ]

  const pendingCount = approvals.filter((a) => a.status === "pending").length

  return (
    <>
      <PageHeading
        title="Multi-Department Approvals"
        description="Segregation of duties enforcement, anti-self-approval protection, and high-risk operational authorizations."
      >
        <Button variant="secondary" onClick={loadApprovals}>
          <RotateCw size={15} />
          Refresh Requests
        </Button>
      </PageHeading>

      {/* Segregation of Duties Banner in System Style */}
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
        <ShieldCheck size={18} style={{ color: "var(--brand)", flexShrink: 0 }} />
        <div>
          <strong style={{ color: "#665042" }}>Segregation of Duties Policy:</strong> Requesters cannot approve their own requests under any circumstance. All approval decisions require auditable explanatory remarks (at least 10 characters).
        </div>
      </div>

      {/* Main Filter & Tabs Header */}
      <div
        className="card"
        style={{
          padding: "14px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "18px",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div className="day-tabs">
          {[
            { id: "pending", label: `Pending Review${pendingCount > 0 ? ` (${pendingCount})` : ""}` },
            { id: "approved", label: "Approved" },
            { id: "rejected", label: "Rejected" },
            { id: "ALL", label: "All Records" },
          ].map((tab) => (
            <button
              key={tab.id}
              className={statusFilter === tab.id ? "selected" : ""}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span className="muted" style={{ fontSize: "11px" }}>Category:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ fontSize: "11px", padding: "6px 10px" }}
          >
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="card" style={{ padding: "40px", textAlign: "center", color: "var(--muted)" }}>
          Loading approval requests from server...
        </div>
      ) : approvals.length === 0 ? (
        <div className="card empty">
          <ShieldCheck size={36} style={{ color: "var(--brand)", opacity: 0.6 }} />
          <h3>No approval requests found</h3>
          <p className="muted">There are currently no requests matching the selected status or category.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: "16px", marginBottom: "25px" }}>
          {approvals.map((req) => (
            <div
              key={req.id}
              className="card"
              style={{
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "14px",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.5px", color: "var(--brand)" }}>
                        {req.approval_category.replace(/_/g, " ")}
                      </strong>
                      <span className="plate">{req.department_code}</span>
                    </div>
                    <div style={{ fontFamily: "Manrope, sans-serif", fontSize: "22px", fontWeight: 750, color: "#292c32", marginTop: "4px" }}>
                      {formatCurrency(req.requested_amount)}
                    </div>
                  </div>
                  <Badge>
                    {req.status === "approved"
                      ? "Approved"
                      : req.status === "rejected"
                        ? "Cancelled"
                        : "Pending"}
                  </Badge>
                </div>

                <div style={{ marginTop: "14px", fontSize: "11px", color: "#6f7887", display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <FileText size={13} style={{ color: "#a0a7b1" }} />
                    <span className="muted">Reference:</span>
                    <strong style={{ fontFamily: "monospace", color: "#434b59" }}>
                      {req.reference_type} #{req.reference_id?.slice(0, 8)}
                    </strong>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <User size={13} style={{ color: "#a0a7b1" }} />
                    <span className="muted">Requester:</span>
                    <strong style={{ color: "#434b59" }}>
                      {req.requester_name || "Staff"} ({req.requester_email || req.requested_by?.slice(0, 8)})
                    </strong>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <Clock size={13} style={{ color: "#a0a7b1" }} />
                    <span className="muted">Requested:</span>
                    <span>{new Date(req.created_at).toLocaleString()}</span>
                  </div>
                </div>

                {req.details_json && Object.keys(req.details_json).length > 0 && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px",
                      background: "#fafbfc",
                      border: "1px solid var(--border)",
                      borderRadius: "6px",
                      fontSize: "10px",
                      fontFamily: "monospace",
                      color: "#667182",
                    }}
                  >
                    {req.reference_type.startsWith("cashier_") ? (
                      <dl style={{ display: "grid", gap: 4, fontSize: 12 }}>
                        {req.details_json.invoiceReference && <div><dt>Invoice</dt><dd>{req.details_json.invoiceReference}</dd></div>}
                        {req.details_json.method && <div><dt>Tender</dt><dd>{req.details_json.method}</dd></div>}
                        {req.details_json.supportingReference && <div><dt>Supporting reference</dt><dd>{req.details_json.supportingReference}</dd></div>}
                        {req.details_json.expectedCash && <div><dt>Expected / counted / variance</dt><dd>{req.details_json.expectedCash} / {req.details_json.countedCash} / {req.details_json.variance}</dd></div>}
                        <div><dt>Reason</dt><dd>{req.details_json.reason}</dd></div>
                      </dl>
                    ) : JSON.stringify(req.details_json)}
                  </div>
                )}

                {req.status !== "pending" && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      background: req.status === "approved" ? "#edf7f1" : "#fdf0ef",
                      border: `1px solid ${req.status === "approved" ? "#cbe9d7" : "#fbd3d3"}`,
                      fontSize: "11px",
                    }}
                  >
                    <div style={{ fontWeight: 650, color: req.status === "approved" ? "var(--green)" : "var(--red)", display: "flex", alignItems: "center", gap: "6px" }}>
                      {req.status === "approved" ? <CheckCircle size={13} /> : <XCircle size={13} />}
                      <span>
                        {req.status === "approved" ? "Approved" : "Rejected"} by {req.decider_name || "Manager"}
                      </span>
                    </div>
                    {req.decision_reason && (
                      <p style={{ margin: "4px 0 0", color: "#555f6d", fontStyle: "italic" }}>
                        "{req.decision_reason}"
                      </p>
                    )}
                    {req.decided_at && (
                      <div style={{ fontSize: "9px", color: "var(--muted)", marginTop: "4px" }}>
                        {new Date(req.decided_at).toLocaleString()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons for Pending Items */}
              {req.status === "pending" && canDecide && req.requested_by !== userId && (
                <div
                  style={{
                    paddingTop: "12px",
                    borderTop: "1px solid var(--border)",
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "8px",
                  }}
                >
                  <Button
                    variant="ghost"
                    style={{ color: "var(--red)", fontSize: "11px", padding: "6px 12px" }}
                    onClick={() => openDecisionModal(req, "rejected")}
                  >
                    <XCircle size={14} />
                    Reject
                  </Button>
                  <Button
                    variant="primary"
                    style={{ fontSize: "11px", padding: "6px 14px" }}
                    onClick={() => openDecisionModal(req, "approved")}
                  >
                    <CheckCircle size={14} />
                    Approve
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Decision Remarks Modal */}
      {selectedApproval && (
        <Modal
          title={`${decisionType === "approved" ? "Approve" : "Reject"} Request: ${selectedApproval.approval_category}`}
          onClose={() => setSelectedApproval(null)}
        >
          <form onSubmit={handleSubmitDecision} className="form">
            {errorMessage && (
              <div className="warning-box" style={{ background: "#fdf0f0", borderColor: "#fbd3d3", color: "var(--red)" }}>
                <p>{errorMessage}</p>
              </div>
            )}

            <div
              style={{
                padding: "12px 14px",
                background: "var(--orange-bg)",
                border: "1px solid #f6e0d3",
                borderRadius: "8px",
                fontSize: "11px",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div>
                <span className="muted">Requested Amount:</span>{" "}
                <strong style={{ color: "#292c32", fontSize: "13px" }}>
                  {formatCurrency(selectedApproval.requested_amount)}
                </strong>
              </div>
              <div>
                <span className="muted">Requester:</span>{" "}
                <strong style={{ color: "#434b59" }}>{selectedApproval.requester_name || "Staff"}</strong>
              </div>
              <div>
                <span className="muted">Department:</span>{" "}
                <strong style={{ fontFamily: "monospace", color: "#434b59" }}>{selectedApproval.department_code}</strong>
              </div>
            </div>

            <label>
              Justification Remarks (Minimum 10 Characters) *
              <textarea
                required
                rows={3}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="Explain the business justification for approving or rejecting this request..."
              />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: "var(--muted)" }}>
                <span>Required for enterprise compliance audit log.</span>
                <span>{decisionReason.trim().length} / 10 min characters</span>
              </div>
            </label>

            <div className="form-actions">
              <Button variant="ghost" onClick={() => setSelectedApproval(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={submitting || decisionReason.trim().length < 10}
                style={decisionType === "rejected" ? { background: "var(--red)", borderColor: "var(--red)" } : undefined}
              >
                {submitting
                  ? "Processing..."
                  : `Confirm ${decisionType === "approved" ? "Approval" : "Rejection"}`}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

export default ApprovalsPage
