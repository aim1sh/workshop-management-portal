import { useEffect, useState, FormEvent, ChangeEvent } from "react"
import {
  RotateCw,
  Plus,
  Search,
  Ban,
  Eye,
  FileText,
  AlertCircle,
  Paperclip,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ArrowRightLeft,
  X,
} from "lucide-react"
import { Badge, Button, Modal, PageHeading } from "../../components/ui"
import { money, type Row } from "../../data"
import { fetchBackendApi } from "../../api/client"
import { type AuthUser } from "../../components/auth/AuthGuard"

export interface ExpenseRecord {
  id: string
  dbId: string
  reference: string
  description: string
  category: string
  amount: number
  date: string
  status: "Pending Approval" | "Approved" | "Paid" | "Rejected" | "Voided" | string
  rawStatus?: string
  vendor: string
  paymentMethod: string
  accountName: string
  department: string
  receiptAttachment?: string | null
  reversalOfId?: string | null
  voidReason?: string | null
}

const CATEGORIES = [
  "Parts Purchase",
  "Rent",
  "Utilities",
  "Salaries",
  "Maintenance",
  "Other",
] as const

const DEPARTMENTS = [
  { code: "DEP-ACC", name: "Accounts & Finance (DEP-ACC)" },
  { code: "DEP-MEC", name: "Mechanical Workshop (DEP-MEC)" },
  { code: "DEP-PRT", name: "Spare Parts (DEP-PRT)" },
  { code: "DEP-SLS", name: "Vehicle Sales (DEP-SLS)" },
  { code: "DEP-BNP", name: "Body & Paint (DEP-BNP)" },
]

export function ExpensesPage({
  currentUser,
  notify,
}: {
  currentUser?: AuthUser | null
  notify: (s: string) => void
  config?: any
  onAdd?: (r: Row) => void
}) {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("ALL")
  const [selectedStatus, setSelectedStatus] = useState("ALL")

  // Modals
  const [showRecordModal, setShowRecordModal] = useState(false)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [showReverseModal, setShowReverseModal] = useState(false)
  const [selectedExpense, setSelectedExpense] = useState<ExpenseRecord | null>(null)

  // Duplicate submission protection
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  // Record Form state
  const [category, setCategory] = useState<string>(CATEGORIES[0])
  const [description, setDescription] = useState("")
  const [amount, setAmount] = useState<number>(0)
  const [date, setDate] = useState(new Date().toISOString().split("T")[0])
  const [vendor, setVendor] = useState("")
  const [paymentMethod, setPaymentMethod] = useState("cash")
  const [accountName, setAccountName] = useState("Operating Account")
  const [department, setDepartment] = useState("DEP-ACC")
  const [receiptAttachment, setReceiptAttachment] = useState<string | null>(null)
  const [receiptFileName, setReceiptFileName] = useState("")

  // Reverse / Void Form state
  const [reversalReason, setReversalReason] = useState("")

  const loadExpenses = async () => {
    try {
      setLoading(true)
      const res = await fetchBackendApi<{ total: number; items: ExpenseRecord[] }>("expenses")
      if (res?.items) {
        setExpenses(res.items)
      }
    } catch (err: any) {
      console.error("Failed to load expenses:", err)
      notify("Failed to retrieve expenses from database.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadExpenses()
  }, [])

  // Filtered expenses
  const filteredExpenses = expenses.filter((e) => {
    if (selectedCategory !== "ALL" && e.category !== selectedCategory) return false
    if (selectedStatus !== "ALL" && e.status !== selectedStatus) return false
    if (!search) return true
    const q = search.toLowerCase()
    return (
      e.reference.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.vendor.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q)
    )
  })

  // Handle file attachment upload
  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setReceiptFileName(file.name)
    const reader = new FileReader()
    reader.onload = () => {
      setReceiptAttachment(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  // Handle Record Expense Submit
  const handleRecordExpense = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setErrorMessage("")

    if (amount <= 0) {
      setErrorMessage("Expense amount must be a number greater than zero.")
      return
    }

    if (!description.trim()) {
      setErrorMessage("Description is required.")
      return
    }

    try {
      setIsSubmitting(true)
      const payload = {
        category,
        description: description.trim(),
        amount,
        date,
        vendor: vendor.trim() || undefined,
        paymentMethod,
        accountName: accountName.trim() || "Operating Account",
        department,
        receiptAttachment,
      }

      const res = await fetchBackendApi<{
        id: string
        reference: string
        requiresApproval?: boolean
        status: string
      }>("expenses", {
        method: "POST",
        body: JSON.stringify(payload),
      })

      if (res?.requiresApproval) {
        notify(
          `Expense ${res.reference} recorded. Amount exceeds PKR 25,000 and has been routed to the Approvals page.`
        )
      } else {
        notify(`Expense ${res.reference || res.id} recorded successfully.`)
      }

      setShowRecordModal(false)
      // Reset form
      setDescription("")
      setAmount(0)
      setVendor("")
      setReceiptAttachment(null)
      setReceiptFileName("")
      await loadExpenses()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to record expense.")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Handle Void / Reverse Expense Submit
  const handleReverseExpense = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting || !selectedExpense) return
    setErrorMessage("")

    if (reversalReason.trim().length < 10) {
      setErrorMessage("Reversal reason must be at least 10 characters explaining the business justification.")
      return
    }

    try {
      setIsSubmitting(true)
      const res = await fetchBackendApi<{
        success: boolean
        reversalReference: string
      }>(`expenses/${selectedExpense.reference}/reverse`, {
        method: "POST",
        body: JSON.stringify({ reason: reversalReason.trim() }),
      })

      notify(`Expense ${selectedExpense.reference} reversed. Linked reversal record #${res.reversalReference} created.`)
      setShowReverseModal(false)
      setReversalReason("")
      await loadExpenses()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to reverse expense.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const openReverseModal = (exp: ExpenseRecord) => {
    setSelectedExpense(exp)
    setReversalReason("")
    setErrorMessage("")
    setShowReverseModal(true)
  }

  const openDetailModal = (exp: ExpenseRecord) => {
    setSelectedExpense(exp)
    setShowDetailModal(true)
  }

  // Status Badge Tone helper
  const getStatusTone = (st: string) => {
    switch (st) {
      case "Approved":
      case "Paid":
        return "green"
      case "Pending Approval":
        return "amber"
      case "Rejected":
      case "Voided":
        return "red"
      default:
        return "neutral"
    }
  }

  return (
    <>
      <PageHeading
        title="Operating Expenses"
        description="Append-only operating expense ledger. Expenses exceeding PKR 25,000 trigger multi-department segregation of duties approvals."
      >
        <Button variant="secondary" onClick={loadExpenses}>
          <RotateCw size={15} />
          Refresh
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            setShowRecordModal(true)
            setErrorMessage("")
          }}
        >
          <Plus size={16} />
          Record Expense
        </Button>
      </PageHeading>

      {/* Main Card */}
      <div className="card">
        <div className="filter-bar">
          <div className="table-search">
            <Search size={16} />
            <input
              placeholder="Search by reference or description"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="ALL">All Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Pending Approval">Pending Approval</option>
            <option value="Paid">Paid</option>
            <option value="Rejected">Rejected</option>
            <option value="Voided">Voided</option>
          </select>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>REFERENCE</th>
                <th>CATEGORY</th>
                <th>DESCRIPTION</th>
                <th>VENDOR / PAYEE</th>
                <th>DATE</th>
                <th>METHOD & ACCOUNT</th>
                <th style={{ textAlign: "right" }}>AMOUNT</th>
                <th>STATUS</th>
                <th style={{ textAlign: "right" }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    Loading expenses from PostgreSQL ledger...
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    No matching expenses found.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="interactive-row" onClick={() => openDetailModal(exp)}>
                    <td>
                      <strong style={{ fontFamily: "monospace", color: "var(--brand, #ee703d)" }}>
                        {exp.reference}
                      </strong>
                    </td>
                    <td>
                      <span className="plate">{exp.category}</span>
                    </td>
                    <td>
                      <strong style={{ display: "block", color: "#374151" }}>{exp.description}</strong>
                      {exp.reversalOfId && (
                        <small style={{ color: "#dc2626", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          <ArrowRightLeft size={11} /> Reversal Record
                        </small>
                      )}
                    </td>
                    <td>
                      <span style={{ fontSize: "12px", color: "#4b5563" }}>{exp.vendor || "—"}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: "12px" }}>{exp.date}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: "11px", display: "block", textTransform: "uppercase" }}>
                        {exp.paymentMethod}
                      </span>
                      <small style={{ color: "var(--muted)" }}>{exp.accountName}</small>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: 700, color: exp.status === "Voided" ? "var(--muted)" : "#111827" }}>
                      {money(exp.amount)}
                    </td>
                    <td>
                      <Badge tone={getStatusTone(exp.status)}>{exp.status}</Badge>
                    </td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <Button
                          variant="ghost"
                          style={{ padding: "4px 8px", minHeight: "28px" }}
                          onClick={() => openDetailModal(exp)}
                          title="View Details"
                        >
                          <Eye size={14} />
                        </Button>
                        {exp.status !== "Voided" && !exp.reference.startsWith("REV-") && (
                          <Button
                            variant="ghost"
                            style={{ padding: "4px 8px", minHeight: "28px", color: "#dc2626" }}
                            onClick={() => openReverseModal(exp)}
                            title="Void / Reverse Expense"
                          >
                            <Ban size={14} />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* RECORD EXPENSE MODAL */}
      {showRecordModal && (
        <Modal title="Record Operating Expense" onClose={() => setShowRecordModal(false)}>
          <form className="form" onSubmit={handleRecordExpense}>
            {errorMessage && (
              <div className="error-banner" style={{ background: "#fef2f2", color: "#dc2626", padding: "10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                <AlertCircle size={15} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
                {errorMessage}
              </div>
            )}

            <div className="form-grid">
              <label>
                Reference #
                <input
                  value="Auto-generated sequential (EXP-010x)"
                  disabled
                  style={{ background: "#f3f4f6", cursor: "not-allowed", fontFamily: "monospace" }}
                />
              </label>

              <label>
                Category *
                <select value={category} onChange={(e) => setCategory(e.target.value)} required>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ gridColumn: "span 2" }}>
                Expense Description *
                <input
                  required
                  placeholder="e.g. Monthly workshop electricity bill, Bulk oil filters restock"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>

              <label>
                Amount (PKR) * (Must be &gt; 0)
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={amount || ""}
                  onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 15000"
                />
              </label>

              <label>
                Expense Date *
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>

              <label>
                Vendor / Payee Name *
                <input
                  required
                  placeholder="e.g. LESCO, Pak Auto Parts, Property Landlord"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              </label>

              <label>
                Payment Method *
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </label>

              <label>
                Account Name *
                <input
                  required
                  placeholder="e.g. Operating Account, Petty Cash, HBL 4018"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                />
              </label>

              <label>
                Department *
                <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Receipt Attachment Upload */}
            <div style={{ marginTop: "14px", padding: "12px", background: "#f9fafb", borderRadius: "8px", border: "1px dashed var(--border)" }}>
              <label style={{ fontSize: "12px", display: "block", marginBottom: "4px", fontWeight: 600 }}>
                Receipt / Bill Attachment (Image or PDF)
              </label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                style={{ fontSize: "12px" }}
              />
              {receiptFileName && (
                <div style={{ marginTop: "6px", fontSize: "12px", color: "var(--brand)" }}>
                  <Paperclip size={13} style={{ display: "inline", marginRight: "4px" }} />
                  Attached: {receiptFileName}
                </div>
              )}
            </div>

            {/* Threshold Notification */}
            {amount > 25000 && (
              <div style={{ marginTop: "12px", background: "#fef3c7", padding: "10px 14px", borderRadius: "8px", fontSize: "12px", color: "#92400e" }}>
                <ShieldAlert size={16} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
                <strong>Approval Requirement:</strong> Expenses over PKR 25,000 are placed in <em>Pending Approval</em> and routed to the multi-department Approvals queue. The requester cannot approve their own submission.
              </div>
            )}

            <div className="form-actions" style={{ marginTop: "16px" }}>
              <Button type="button" onClick={() => setShowRecordModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Recording..." : "Record Expense"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* VOID / REVERSE EXPENSE MODAL */}
      {showReverseModal && selectedExpense && (
        <Modal title={`Void / Reverse Expense ${selectedExpense.reference}`} onClose={() => setShowReverseModal(false)}>
          <form className="form" onSubmit={handleReverseExpense}>
            <div style={{ background: "#fef2f2", border: "1px solid #fee2e2", padding: "12px", borderRadius: "8px", marginBottom: "14px", color: "#991b1b", fontSize: "12px" }}>
              <ShieldAlert size={16} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
              <strong>No-Delete Audit Enforcement:</strong> To preserve GAAP financial integrity, expenses cannot be deleted. Voiding preserves the original record and inserts an auditable linked reversal record.
            </div>

            {errorMessage && (
              <div className="error-banner" style={{ background: "#fef2f2", color: "#dc2626", padding: "10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {errorMessage}
              </div>
            )}

            <div style={{ background: "#f9fafb", padding: "10px", borderRadius: "6px", marginBottom: "12px", fontSize: "12px" }}>
              <div><strong>Expense:</strong> {selectedExpense.reference} · {selectedExpense.description}</div>
              <div><strong>Vendor:</strong> {selectedExpense.vendor}</div>
              <div><strong>Amount:</strong> {money(selectedExpense.amount)}</div>
            </div>

            <label style={{ display: "block", marginBottom: "14px" }}>
              Reversal Reason (Minimum 10 Characters) *
              <textarea
                rows={3}
                required
                placeholder="Explain the justification for reversing this expense entry..."
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                style={{ width: "100%", marginTop: "4px" }}
              />
              <small style={{ color: reversalReason.trim().length >= 10 ? "#16a34a" : "var(--muted)" }}>
                {reversalReason.trim().length} / 10 minimum characters
              </small>
            </label>

            <div className="form-actions">
              <Button type="button" onClick={() => setShowReverseModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                style={{ background: "#dc2626" }}
                disabled={isSubmitting || reversalReason.trim().length < 10}
              >
                {isSubmitting ? "Reversing..." : "Confirm Void & Reversal"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* DETAIL MODAL */}
      {showDetailModal && selectedExpense && (
        <Modal title={`Expense Details · ${selectedExpense.reference}`} onClose={() => setShowDetailModal(false)}>
          <div className="form">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border)", paddingBottom: "12px", marginBottom: "14px" }}>
              <div>
                <strong style={{ fontSize: "18px", fontFamily: "monospace", color: "var(--brand)" }}>
                  {selectedExpense.reference}
                </strong>
                <div style={{ fontSize: "12px", color: "var(--muted)" }}>Category: {selectedExpense.category}</div>
              </div>
              <Badge tone={getStatusTone(selectedExpense.status)}>{selectedExpense.status}</Badge>
            </div>

            <div className="detail-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "16px" }}>
              <div>
                <small style={{ color: "var(--muted)" }}>DESCRIPTION</small>
                <strong>{selectedExpense.description}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>VENDOR / PAYEE</small>
                <strong>{selectedExpense.vendor || "—"}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>EXPENSE DATE</small>
                <strong>{selectedExpense.date}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>AMOUNT</small>
                <strong style={{ fontSize: "16px", color: "#111827" }}>{money(selectedExpense.amount)}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>PAYMENT METHOD</small>
                <strong style={{ textTransform: "capitalize" }}>{selectedExpense.paymentMethod}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>ACCOUNT NAME</small>
                <strong>{selectedExpense.accountName}</strong>
              </div>
              <div>
                <small style={{ color: "var(--muted)" }}>DEPARTMENT</small>
                <span className="plate">{selectedExpense.department}</span>
              </div>
            </div>

            {selectedExpense.receiptAttachment && (
              <div style={{ marginBottom: "14px", padding: "10px", background: "#f9fafb", borderRadius: "8px" }}>
                <small style={{ color: "var(--muted)", display: "block", marginBottom: "6px" }}>RECEIPT / BILL ATTACHMENT</small>
                {selectedExpense.receiptAttachment.startsWith("data:image") ? (
                  <img
                    src={selectedExpense.receiptAttachment}
                    alt="Receipt Bill"
                    style={{ maxHeight: "200px", borderRadius: "6px", border: "1px solid var(--border)" }}
                  />
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--brand)", fontSize: "13px" }}>
                    <Paperclip size={16} /> Attached Receipt Document
                  </div>
                )}
              </div>
            )}

            {selectedExpense.voidReason && (
              <div style={{ background: "#fef2f2", padding: "10px", borderRadius: "6px", fontSize: "12px", color: "#991b1b", marginBottom: "14px" }}>
                <strong>Reversal Reason:</strong> {selectedExpense.voidReason}
              </div>
            )}

            <div className="form-actions">
              <Button type="button" onClick={() => setShowDetailModal(false)}>
                Close
              </Button>
              {selectedExpense.status !== "Voided" && !selectedExpense.reference.startsWith("REV-") && (
                <Button
                  variant="primary"
                  type="button"
                  style={{ background: "#dc2626" }}
                  onClick={() => {
                    setShowDetailModal(false)
                    openReverseModal(selectedExpense)
                  }}
                >
                  <Ban size={15} />
                  Void / Reverse
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
