import { useEffect, useState, FormEvent } from "react"
import {
  FileText,
  Plus,
  Search,
  RotateCw,
  Printer,
  Ban,
  CreditCard,
  Eye,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
  ShieldAlert,
  Calendar,
  Trash2,
  X,
} from "lucide-react"
import { Badge, Button, Modal, PageHeading } from "../../components/ui"
import { money, type Row } from "../../data"
import { fetchBackendApi } from "../../api/client"
import { type AuthUser } from "../../components/auth/AuthGuard"

export interface InvoiceItem {
  id: string
  dbId: string
  workOrderId?: string
  workOrderRef?: string
  customerId?: string
  customer: string
  customerPhone?: string
  vehicle?: string
  plate?: string
  subtotal: number
  taxAmount: number
  discountAmount: number
  amount: number
  paid: number
  balance: number
  status: "Draft" | "Issued" | "Partially Paid" | "Paid" | "Void" | string
  rawStatus?: string
  date: string
  dueDate: string
  voidReason?: string | null
  voidedAt?: string | null
  lines?: Array<{
    itemType: string
    description: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }>
  payments?: Array<{
    id: string
    reference: string
    amount: number
    method: string
    date: string
  }>
}

interface CompletedWorkOrder {
  id: string
  ref: string
  customerId: string
  customerName: string
  customerPhone?: string
  vehicle: string
  service: string
  status: string
  lines: Array<{
    itemType: string
    description: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }>
}

interface CustomerOption {
  id: string
  name: string
  phone: string
}

export function InvoicesPage({
  currentUser,
  notify,
  canCreate = true,
  onInvoicesChanged,
}: {
  currentUser?: AuthUser | null
  canCreate?: boolean
  notify: (s: string) => void
  config?: any
  onAdd?: (r: Row) => void
  onInvoicesChanged?: () => void
}) {
  const [invoices, setInvoices] = useState<InvoiceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>("All")
  const [search, setSearch] = useState("")

  // Modals state
  const [showNewModal, setShowNewModal] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [showVoidModal, setShowVoidModal] = useState(false)

  // Duplicate submit protection
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  // Form states for New Invoice
  const [customers, setCustomers] = useState<CustomerOption[]>([])
  const [completedWorkOrders, setCompletedWorkOrders] = useState<CompletedWorkOrder[]>([])
  const [customerSearch, setCustomerSearch] = useState("")
  const [selectedCustomerId, setSelectedCustomerId] = useState("")
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState("")
  const [issueDate, setIssueDate] = useState(new Date().toISOString().split("T")[0])
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]
  )
  const [lineItems, setLineItems] = useState<
    Array<{ itemType: string; description: string; quantity: number; unitPrice: number; lineTotal: number }>
  >([
    { itemType: "labor", description: "Standard Diagnostic & Labor", quantity: 1, unitPrice: 3500, lineTotal: 3500 },
  ])
  const [discountAmount, setDiscountAmount] = useState<number>(0)
  const [taxAmount, setTaxAmount] = useState<number>(0)
  const [notes, setNotes] = useState("")

  // Payment form states
  const [payAmount, setPayAmount] = useState<number>(0)
  const [payMethod, setPayMethod] = useState("cash")
  const [payDate, setPayDate] = useState(new Date().toISOString().split("T")[0])
  const [payReference, setPayReference] = useState("")
  const [lastReceipt, setLastReceipt] = useState<string | null>(null)

  // Void form states
  const [voidReason, setVoidReason] = useState("")

  const loadInvoices = async () => {
    try {
      setLoading(true)
      const res = await fetchBackendApi<{ total: number; items: InvoiceItem[] }>("invoices")
      if (res?.items) {
        setInvoices(res.items)
      }
    } catch (err: any) {
      console.error("Failed to load invoices:", err)
      notify("Failed to retrieve invoices from PostgreSQL.")
    } finally {
      setLoading(false)
    }
  }

  const loadFormData = async () => {
    try {
      const [custRes, woRes] = await Promise.all([
        fetchBackendApi<{ items: Array<{ id: string; name: string; phone: string }> }>("customers").catch(() => ({ items: [] })),
        fetchBackendApi<{ items: CompletedWorkOrder[] }>("work-orders/completed").catch(() => ({ items: [] })),
      ])
      if (custRes?.items) setCustomers(custRes.items)
      if (woRes?.items) setCompletedWorkOrders(woRes.items)
    } catch (err) {
      console.error("Failed to load form lookup data:", err)
    }
  }

  useEffect(() => {
    loadInvoices()
    loadFormData()
  }, [])

  // Summary counts
  const counts = {
    All: invoices.length,
    Paid: invoices.filter((i) => i.status === "Paid").length,
    Unpaid: invoices.filter((i) => i.status === "Unpaid").length,
    "Partially Paid": invoices.filter((i) => i.status === "Partially Paid").length,
    Draft: invoices.filter((i) => i.status === "Draft").length,
  }

  // Filtered invoices
  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter !== "All" && inv.status !== statusFilter) return false
    if (!search) return true
    const q = search.toLowerCase()
    return (
      inv.id.toLowerCase().includes(q) ||
      inv.customer.toLowerCase().includes(q) ||
      (inv.workOrderRef && inv.workOrderRef.toLowerCase().includes(q)) ||
      (inv.vehicle && inv.vehicle.toLowerCase().includes(q)) ||
      (inv.plate && inv.plate.toLowerCase().includes(q))
    )
  })

  // Calculations for New Invoice
  const subtotal = lineItems.reduce((sum, item) => sum + (Number(item.quantity) * Number(item.unitPrice)), 0)
  const total = Math.max(0, subtotal - Number(discountAmount || 0) + Number(taxAmount || 0))

  const handleWorkOrderSelect = (woId: string) => {
    setSelectedWorkOrderId(woId)
    const matched = completedWorkOrders.find((w) => w.id === woId)
    if (matched) {
      if (matched.customerId) setSelectedCustomerId(matched.customerId)
      if (matched.lines && matched.lines.length > 0) {
        setLineItems(matched.lines)
      }
    }
  }

  const handleAddLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      { itemType: "part", description: "Replacement Part", quantity: 1, unitPrice: 0, lineTotal: 0 },
    ])
  }

  const handleRemoveLineItem = (index: number) => {
    if (lineItems.length <= 1) return
    setLineItems((prev) => prev.filter((_, i) => i !== index))
  }

  const handleLineItemChange = (index: number, field: string, value: any) => {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item
        const updated = { ...item, [field]: value }
        if (field === "quantity" || field === "unitPrice") {
          const q = Math.max(0, parseFloat(field === "quantity" ? value : String(item.quantity)) || 0)
          const p = Math.max(0, parseFloat(field === "unitPrice" ? value : String(item.unitPrice)) || 0)
          updated.lineTotal = Math.round(q * p * 100) / 100
        }
        return updated
      })
    )
  }

  // Create Invoice Submission
  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setErrorMessage("")

    if (!selectedCustomerId) {
      setErrorMessage("Please select a customer.")
      return
    }

    if (new Date(dueDate) < new Date(issueDate)) {
      setErrorMessage("Due date must be on or after the issue date.")
      return
    }

    try {
      setIsSubmitting(true)
      const payload = {
        customerId: selectedCustomerId,
        workOrderId: selectedWorkOrderId || null,
        issueDate,
        dueDate,
        lineItems,
        discountAmount: Number(discountAmount || 0),
        taxAmount: Number(taxAmount || 0),
        notes,
      }

      const res = await fetchBackendApi<{ id: string; reference: string; approvalRequested?: boolean }>(
        "invoices",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      )

      if (res?.approvalRequested) {
        notify(`Invoice ${res.reference} created. Discount of ${money(discountAmount)} submitted for Director approval.`)
      } else {
        notify(`Invoice ${res.reference || res.id} successfully issued.`)
      }

      setShowNewModal(false)
      // Reset form
      setSelectedCustomerId("")
      setSelectedWorkOrderId("")
      setDiscountAmount(0)
      setTaxAmount(0)
      setNotes("")
      await loadInvoices()
      onInvoicesChanged?.()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to create invoice.")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Record Payment Submission
  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting || !selectedInvoice) return
    setErrorMessage("")

    if (payAmount <= 0) {
      setErrorMessage("Payment amount must be greater than zero.")
      return
    }

    if (payAmount > selectedInvoice.balance + 0.01) {
      setErrorMessage(`Payment cannot exceed outstanding balance of ${money(selectedInvoice.balance)}.`)
      return
    }

    try {
      setIsSubmitting(true)
      const idempKey = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `pay-${selectedInvoice.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const res = await fetchBackendApi<{
        paymentId: string
        receiptNumber: string
        remainingBalance: number
        invoiceStatus: string
      }>(`invoices/${selectedInvoice.id}/payments`, {
        method: "POST",
        headers: { "Idempotency-Key": idempKey },
        body: JSON.stringify({
          amount: payAmount,
          method: payMethod,
          date: payDate,
          reference: payReference || undefined,
          idempotencyKey: idempKey,
        }),
      })

      setLastReceipt(res.receiptNumber)
      notify(`Payment of ${money(payAmount)} recorded. Receipt #${res.receiptNumber} issued.`)
      setShowPaymentModal(false)
      await loadInvoices()
      onInvoicesChanged?.()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to record payment.")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Void Invoice Submission
  const handleVoidInvoice = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting || !selectedInvoice) return
    setErrorMessage("")

    if (voidReason.trim().length < 10) {
      setErrorMessage("Void reason must be at least 10 characters explaining the justification.")
      return
    }

    try {
      setIsSubmitting(true)
      await fetchBackendApi(`invoices/${selectedInvoice.id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: voidReason.trim() }),
      })

      notify(`Invoice ${selectedInvoice.id} has been voided.`)
      setShowVoidModal(false)
      setVoidReason("")
      await loadInvoices()
      onInvoicesChanged?.()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to void invoice.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const openPaymentModal = (inv: InvoiceItem) => {
    setSelectedInvoice(inv)
    setPayAmount(inv.balance)
    setPayDate(new Date().toISOString().split("T")[0])
    setPayMethod("cash")
    setPayReference("")
    setErrorMessage("")
    setShowPaymentModal(true)
  }

  const openVoidModal = (inv: InvoiceItem) => {
    setSelectedInvoice(inv)
    setVoidReason("")
    setErrorMessage("")
    setShowVoidModal(true)
  }

  const openDetailModal = async (inv: InvoiceItem) => {
    try {
      const full = await fetchBackendApi<InvoiceItem>(`invoices/${inv.id}`)
      setSelectedInvoice(full)
    } catch {
      setSelectedInvoice(inv)
    }
    setShowDetailModal(true)
  }

  return (
    <>
      <PageHeading
        title="Invoices & Receivables"
        description="AutoCare Workshop financial invoices ledger. Issued invoices are system-driven and strictly locked against manual tampering."
      >
        <Button variant="secondary" onClick={loadInvoices}>
          <RotateCw size={15} />
          Refresh
        </Button>
        {canCreate !== false && (
          <Button
            variant="primary"
            onClick={() => {
              setShowNewModal(true)
              setErrorMessage("")
            }}
          >
            <Plus size={16} />
            New Invoice
          </Button>
        )}
      </PageHeading>

      {/* Summary Cards with Filter Selection */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "14px",
          marginBottom: "18px",
        }}
      >
        {(["All", "Paid", "Unpaid", "Partially Paid", "Draft"] as const).map((st) => {
          const isSelected = statusFilter === st
          return (
            <div
              key={st}
              onClick={() => setStatusFilter(st)}
              className="card"
              style={{
                padding: "16px",
                cursor: "pointer",
                border: isSelected ? "2px solid var(--brand, #ee703d)" : "1px solid var(--border)",
                background: isSelected ? "var(--orange-bg, #fff8f5)" : "#fff",
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <span style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>{st.toUpperCase()}</span>
                <Badge tone={st === "Paid" ? "green" : st === "Draft" ? "neutral" : st === "Void" ? "red" : "amber"}>
                  {st}
                </Badge>
              </div>
              <div style={{ fontSize: "22px", fontWeight: 700, color: "#111827" }}>
                {counts[st]} <span style={{ fontSize: "13px", fontWeight: 400, color: "var(--muted)" }}>invoices</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Main Table Card */}
      <div className="card">
        <div className="filter-bar">
          <div className="table-search">
            <Search size={16} />
            <input
              placeholder="Search by invoice #, work order, customer or plate..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ fontSize: "12px", color: "var(--muted)", fontWeight: 600 }}>
            Showing {filteredInvoices.length} of {invoices.length} invoices
          </div>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>INVOICE #</th>
                <th>WORK ORDER</th>
                <th>CUSTOMER</th>
                <th>VEHICLE</th>
                <th>ISSUED</th>
                <th>DUE</th>
                <th style={{ textAlign: "right" }}>TOTAL</th>
                <th style={{ textAlign: "right" }}>PAID</th>
                <th style={{ textAlign: "right" }}>BALANCE</th>
                <th>STATUS</th>
                <th style={{ textAlign: "right" }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    Loading financial records from database...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    No matching invoices found for the current filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="interactive-row" onClick={() => openDetailModal(inv)}>
                    <td>
                      <strong style={{ fontFamily: "monospace", color: "var(--brand, #ee703d)" }}>
                        {inv.id}
                      </strong>
                    </td>
                    <td>
                      <span className="plate">{inv.workOrderRef || "—"}</span>
                    </td>
                    <td>
                      <strong style={{ display: "block", color: "#374151" }}>{inv.customer}</strong>
                      {inv.customerPhone && <small style={{ color: "var(--muted)" }}>{inv.customerPhone}</small>}
                    </td>
                    <td>
                      <span style={{ fontSize: "12px", color: "#4b5563" }}>{inv.vehicle || "—"}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: "12px" }}>{inv.date}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: "12px" }}>{inv.dueDate}</span>
                    </td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>{money(inv.amount)}</td>
                    <td style={{ textAlign: "right", color: inv.paid > 0 ? "#16a34a" : "var(--muted)" }}>
                      {money(inv.paid)}
                    </td>
                    <td style={{ textAlign: "right", fontWeight: 700, color: inv.balance > 0 ? "#dc2626" : "var(--muted)" }}>
                      {money(inv.balance)}
                    </td>
                    <td>
                      <Badge tone={inv.status === "Paid" ? "green" : inv.status === "Draft" ? "neutral" : inv.status === "Void" ? "red" : "amber"}>
                        {inv.status}
                      </Badge>
                    </td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <Button
                          variant="ghost"
                          style={{ padding: "4px 8px", minHeight: "28px" }}
                          onClick={() => openDetailModal(inv)}
                          title="View Details"
                        >
                          <Eye size={14} />
                        </Button>
                        {inv.balance > 0 && inv.status !== "Void" && (
                          <Button
                            variant="secondary"
                            style={{ padding: "4px 8px", minHeight: "28px", color: "var(--brand)" }}
                            onClick={() => openPaymentModal(inv)}
                            title="Record Payment"
                          >
                            <CreditCard size={14} />
                            Pay
                          </Button>
                        )}
                        {inv.status !== "Void" && inv.paid === 0 && (
                          <Button
                            variant="ghost"
                            style={{ padding: "4px 8px", minHeight: "28px", color: "#dc2626" }}
                            onClick={() => openVoidModal(inv)}
                            title="Void Invoice"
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

      {/* NEW INVOICE MODAL */}
      {showNewModal && (
        <Modal title="Create New Invoice" onClose={() => setShowNewModal(false)}>
          <form className="form" onSubmit={handleCreateInvoice}>
            {errorMessage && (
              <div className="error-banner" style={{ background: "#fef2f2", color: "#dc2626", padding: "10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                <AlertCircle size={15} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
                {errorMessage}
              </div>
            )}

            <div className="form-grid">
              <label>
                Invoice Reference #
                <input
                  value="Auto-generated upon save (INV-302x)"
                  disabled
                  style={{ background: "#f3f4f6", cursor: "not-allowed", fontFamily: "monospace" }}
                />
              </label>

              <label>
                Completed Work Order (Optional)
                <select
                  value={selectedWorkOrderId}
                  onChange={(e) => handleWorkOrderSelect(e.target.value)}
                >
                  <option value="">-- Select Completed Work Order --</option>
                  {completedWorkOrders.map((wo) => (
                    <option key={wo.id} value={wo.id}>
                      {wo.ref} · {wo.customerName} · {wo.vehicle} ({wo.status})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Customer *
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  required
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || "No phone"})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Issue Date *
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                />
              </label>

              <label>
                Due Date * (Must be &ge; Issue Date)
                <input
                  type="date"
                  min={issueDate}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </label>

              <label>
                System Status
                <input
                  value="Issued (System-driven)"
                  disabled
                  style={{ background: "#f3f4f6", cursor: "not-allowed" }}
                />
              </label>
            </div>

            {/* Line Items Table */}
            <div style={{ marginTop: "16px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <strong style={{ fontSize: "13px" }}>Invoice Line Items (Labour & Parts)</strong>
                <Button type="button" variant="ghost" style={{ fontSize: "11px", padding: "4px 8px" }} onClick={handleAddLineItem}>
                  <Plus size={13} />
                  Add Line
                </Button>
              </div>

              <div style={{ border: "1px solid var(--border)", borderRadius: "8px", overflow: "hidden" }}>
                <table style={{ width: "100%", fontSize: "12px" }}>
                  <thead style={{ background: "#f9fafb" }}>
                    <tr>
                      <th style={{ width: "120px" }}>TYPE</th>
                      <th>DESCRIPTION</th>
                      <th style={{ width: "80px", textAlign: "right" }}>QTY</th>
                      <th style={{ width: "110px", textAlign: "right" }}>UNIT (PKR)</th>
                      <th style={{ width: "110px", textAlign: "right" }}>TOTAL</th>
                      <th style={{ width: "40px" }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((item, idx) => (
                      <tr key={idx}>
                        <td>
                          <select
                            value={item.itemType}
                            onChange={(e) => handleLineItemChange(idx, "itemType", e.target.value)}
                            style={{ padding: "4px", fontSize: "12px", width: "100%" }}
                          >
                            <option value="labor">Labour</option>
                            <option value="part">Part</option>
                            <option value="other">Other</option>
                          </select>
                        </td>
                        <td>
                          <input
                            value={item.description}
                            onChange={(e) => handleLineItemChange(idx, "description", e.target.value)}
                            placeholder="Description of labour or part"
                            required
                            style={{ padding: "4px 8px", fontSize: "12px", width: "100%" }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={item.quantity}
                            onChange={(e) => handleLineItemChange(idx, "quantity", e.target.value)}
                            required
                            style={{ padding: "4px", fontSize: "12px", textAlign: "right", width: "100%" }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={item.unitPrice}
                            onChange={(e) => handleLineItemChange(idx, "unitPrice", e.target.value)}
                            required
                            style={{ padding: "4px", fontSize: "12px", textAlign: "right", width: "100%" }}
                          />
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>
                          {money(item.quantity * item.unitPrice)}
                        </td>
                        <td style={{ textAlign: "center" }}>
                          {lineItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveLineItem(idx)}
                              style={{ border: "none", background: "none", color: "#ef4444", cursor: "pointer" }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals & Discounts Section */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", background: "#f9fafb", padding: "14px", borderRadius: "8px", marginBottom: "16px" }}>
              <div>
                <label style={{ fontSize: "12px", display: "block", marginBottom: "6px" }}>
                  Discount Amount (PKR)
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                </label>
                {discountAmount > 5000 && (
                  <div style={{ fontSize: "11px", color: "#b45309", background: "#fef3c7", padding: "6px 10px", borderRadius: "6px", marginTop: "4px" }}>
                    <ShieldAlert size={13} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
                    Discounts &gt; PKR 5,000 create an approval request for Director authorization.
                  </div>
                )}
                <label style={{ fontSize: "12px", display: "block", marginTop: "8px" }}>
                  Sales Tax (PKR)
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                </label>
              </div>

              <div style={{ textAlign: "right", display: "flex", flexDirection: "column", justifyContent: "center", gap: "4px" }}>
                <div style={{ color: "var(--muted)", fontSize: "12px" }}>Subtotal: {money(subtotal)}</div>
                <div style={{ color: "#b45309", fontSize: "12px" }}>Discount: -{money(discountAmount)}</div>
                <div style={{ color: "var(--muted)", fontSize: "12px" }}>Tax: +{money(taxAmount)}</div>
                <div style={{ fontSize: "18px", fontWeight: 700, color: "#111827", marginTop: "6px" }}>
                  Grand Total: {money(total)}
                </div>
              </div>
            </div>

            <div className="form-actions">
              <Button type="button" onClick={() => setShowNewModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Issuing Invoice..." : "Issue Invoice"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* RECORD PAYMENT MODAL */}
      {showPaymentModal && selectedInvoice && (
        <Modal title={`Record Payment for ${selectedInvoice.id}`} onClose={() => setShowPaymentModal(false)}>
          <form className="form" onSubmit={handleRecordPayment}>
            {errorMessage && (
              <div className="error-banner" style={{ background: "#fef2f2", color: "#dc2626", padding: "10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                <AlertCircle size={15} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
                {errorMessage}
              </div>
            )}

            <div style={{ background: "#f9fafb", padding: "12px", borderRadius: "8px", marginBottom: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "var(--muted)", fontSize: "12px" }}>Customer:</span>
                <strong>{selectedInvoice.customer}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "var(--muted)", fontSize: "12px" }}>Invoice Total:</span>
                <span>{money(selectedInvoice.amount)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ color: "var(--muted)", fontSize: "12px" }}>Previously Paid:</span>
                <span style={{ color: "#16a34a" }}>{money(selectedInvoice.paid)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid var(--border)", paddingTop: "6px" }}>
                <strong>Outstanding Balance:</strong>
                <strong style={{ color: "#dc2626" }}>{money(selectedInvoice.balance)}</strong>
              </div>
            </div>

            <div className="form-grid">
              <label>
                Payment Amount (PKR) *
                <input
                  type="number"
                  min="1"
                  max={selectedInvoice.balance}
                  step="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                  required
                />
              </label>

              <label>
                Payment Method *
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="bank">Bank Transfer</option>
                  <option value="card">Credit / Debit Card</option>
                  <option value="cheque">Cheque</option>
                </select>
              </label>

              <label>
                Payment Date *
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </label>

              <label>
                Payment / Transaction Reference
                <input
                  placeholder="Auto-generated receipt (e.g. PAY-502)"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                />
              </label>
            </div>

            <div className="form-actions">
              <Button type="button" onClick={() => setShowPaymentModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Recording..." : "Record Payment & Issue Receipt"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* VOID INVOICE MODAL */}
      {showVoidModal && selectedInvoice && (
        <Modal title={`Void Invoice ${selectedInvoice.id}`} onClose={() => setShowVoidModal(false)}>
          <form className="form" onSubmit={handleVoidInvoice}>
            <div style={{ background: "#fef2f2", border: "1px solid #fee2e2", padding: "12px", borderRadius: "8px", marginBottom: "14px", color: "#991b1b", fontSize: "12px" }}>
              <ShieldAlert size={16} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
              <strong>Warning:</strong> Invoices cannot be modified or deleted. Voiding permanently marks this invoice as void and writes to the audit trail.
            </div>

            {errorMessage && (
              <div className="error-banner" style={{ background: "#fef2f2", color: "#dc2626", padding: "10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {errorMessage}
              </div>
            )}

            <label style={{ display: "block", marginBottom: "14px" }}>
              Void Reason (Minimum 10 Characters) *
              <textarea
                rows={3}
                required
                placeholder="Explain why this invoice is being voided/reversed..."
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                style={{ width: "100%", marginTop: "4px" }}
              />
              <small style={{ color: voidReason.trim().length >= 10 ? "#16a34a" : "var(--muted)" }}>
                {voidReason.trim().length} / 10 minimum characters
              </small>
            </label>

            <div className="form-actions">
              <Button type="button" onClick={() => setShowVoidModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                style={{ background: "#dc2626" }}
                disabled={isSubmitting || voidReason.trim().length < 10}
              >
                {isSubmitting ? "Voiding..." : "Confirm Void"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* INVOICE DETAIL & PRINT MODAL */}
      {showDetailModal && selectedInvoice && (
        <Modal title={`Invoice Details · ${selectedInvoice.id}`} onClose={() => setShowDetailModal(false)}>
          <div className="form" id="printable-invoice">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid var(--border)", paddingBottom: "14px", marginBottom: "14px" }}>
              <div>
                <h2 style={{ margin: "0 0 4px 0", fontSize: "20px", color: "var(--brand, #ee703d)" }}>PitPerks Workshop</h2>
                <div style={{ color: "var(--muted)", fontSize: "12px" }}>AutoCare Authorized Service Facility</div>
                <div style={{ color: "var(--muted)", fontSize: "12px" }}>Lahore, Pakistan · +92 42 3576 1234</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "18px", fontWeight: 700, fontFamily: "monospace" }}>{selectedInvoice.id}</div>
                <Badge tone={selectedInvoice.status === "Paid" ? "green" : selectedInvoice.status === "Draft" ? "neutral" : selectedInvoice.status === "Void" ? "red" : "amber"}>
                  {selectedInvoice.status}
                </Badge>
                <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "4px" }}>Issued: {selectedInvoice.date}</div>
                <div style={{ fontSize: "11px", color: "var(--muted)" }}>Due: {selectedInvoice.dueDate}</div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
              <div>
                <small style={{ color: "var(--muted)", display: "block" }}>BILLED TO</small>
                <strong style={{ fontSize: "14px" }}>{selectedInvoice.customer}</strong>
                {selectedInvoice.customerPhone && <div style={{ fontSize: "12px", color: "var(--muted)" }}>{selectedInvoice.customerPhone}</div>}
              </div>
              <div>
                <small style={{ color: "var(--muted)", display: "block" }}>WORK ORDER & VEHICLE</small>
                <strong>{selectedInvoice.workOrderRef || "Direct Service"}</strong>
                <div style={{ fontSize: "12px", color: "var(--muted)" }}>{selectedInvoice.vehicle}</div>
              </div>
            </div>

            {/* Line items table */}
            <div style={{ border: "1px solid var(--border)", borderRadius: "8px", overflow: "hidden", marginBottom: "14px" }}>
              <table style={{ width: "100%", fontSize: "12px" }}>
                <thead style={{ background: "#f9fafb" }}>
                  <tr>
                    <th>TYPE</th>
                    <th>ITEM DESCRIPTION</th>
                    <th style={{ textAlign: "right" }}>QTY</th>
                    <th style={{ textAlign: "right" }}>PRICE</th>
                    <th style={{ textAlign: "right" }}>AMOUNT</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedInvoice.lines && selectedInvoice.lines.length > 0 ? (
                    selectedInvoice.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td>
                          <Badge tone="neutral">{l.itemType.toUpperCase()}</Badge>
                        </td>
                        <td>{l.description}</td>
                        <td style={{ textAlign: "right" }}>{l.quantity}</td>
                        <td style={{ textAlign: "right" }}>{money(l.unitPrice)}</td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>{money(l.lineTotal)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td><Badge tone="neutral">LABOUR</Badge></td>
                      <td>General Workshop Labour & Mechanical Services</td>
                      <td style={{ textAlign: "right" }}>1</td>
                      <td style={{ textAlign: "right" }}>{money(selectedInvoice.amount)}</td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>{money(selectedInvoice.amount)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div style={{ textAlign: "right", padding: "10px", background: "#f9fafb", borderRadius: "8px", marginBottom: "14px" }}>
              <div style={{ color: "var(--muted)", fontSize: "12px" }}>Subtotal: {money(selectedInvoice.subtotal || selectedInvoice.amount)}</div>
              {selectedInvoice.discountAmount > 0 && (
                <div style={{ color: "#b45309", fontSize: "12px" }}>Discount: -{money(selectedInvoice.discountAmount)}</div>
              )}
              {selectedInvoice.taxAmount > 0 && (
                <div style={{ color: "var(--muted)", fontSize: "12px" }}>Tax: +{money(selectedInvoice.taxAmount)}</div>
              )}
              <div style={{ fontSize: "16px", fontWeight: 700, marginTop: "4px" }}>
                Total: {money(selectedInvoice.amount)}
              </div>
              <div style={{ fontSize: "13px", color: "#16a34a", fontWeight: 600 }}>
                Paid: {money(selectedInvoice.paid)}
              </div>
              <div style={{ fontSize: "15px", color: selectedInvoice.balance > 0 ? "#dc2626" : "#16a34a", fontWeight: 700 }}>
                Balance Due: {money(selectedInvoice.balance)}
              </div>
            </div>

            {/* Recorded Payments History */}
            {selectedInvoice.payments && selectedInvoice.payments.length > 0 && (
              <div style={{ marginBottom: "14px" }}>
                <strong style={{ fontSize: "12px", display: "block", marginBottom: "6px" }}>Payment History & Receipts</strong>
                <div style={{ border: "1px solid var(--border)", borderRadius: "6px", overflow: "hidden" }}>
                  <table style={{ width: "100%", fontSize: "11px" }}>
                    <thead style={{ background: "#f9fafb" }}>
                      <tr>
                        <th>RECEIPT #</th>
                        <th>METHOD</th>
                        <th>DATE</th>
                        <th style={{ textAlign: "right" }}>AMOUNT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.payments.map((p) => (
                        <tr key={p.id}>
                          <td style={{ fontFamily: "monospace", color: "var(--brand)" }}>{p.reference}</td>
                          <td>{p.method.toUpperCase()}</td>
                          <td>{p.date}</td>
                          <td style={{ textAlign: "right", fontWeight: 600 }}>{money(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedInvoice.voidReason && (
              <div style={{ background: "#fef2f2", padding: "10px", borderRadius: "6px", fontSize: "12px", color: "#991b1b", marginBottom: "14px" }}>
                <strong>Void Reason:</strong> {selectedInvoice.voidReason}
              </div>
            )}

            <div className="form-actions">
              <Button type="button" onClick={() => window.print()}>
                <Printer size={15} />
                Print / PDF
              </Button>
              {selectedInvoice.balance > 0 && selectedInvoice.status !== "Void" && (
                <Button
                  variant="primary"
                  type="button"
                  onClick={() => {
                    setShowDetailModal(false)
                    openPaymentModal(selectedInvoice)
                  }}
                >
                  <CreditCard size={15} />
                  Record Payment
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
