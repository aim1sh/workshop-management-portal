import { useState } from "react"
import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories, money } from "../../data"
import { Button, Modal } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

export function InvoicesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.invoices
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Invoices"
      section="invoices"
      config={config}
      onAdd={onAdd}
      notify={notify}
      renderAddModal={(onClose, onSave) => (
        <NewInvoiceModal onClose={onClose} onSave={onSave} notify={notify} />
      )}
    />
  )
}

function NewInvoiceModal({
  onClose,
  onSave,
  notify,
}: {
  onClose: () => void
  onSave: (r: Row) => void
  notify: (s: string) => void
}) {
  const today = new Date().toISOString().split("T")[0]
  const defaultDue = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]

  const [customer, setCustomer] = useState("")
  const [phone, setPhone] = useState("")
  const [workshop, setWorkshop] = useState("AutoCare Workshop")
  const [workOrder, setWorkOrder] = useState("")
  const [quantity, setQuantity] = useState<string>("1")
  const [amount, setAmount] = useState<string>("")
  const [total, setTotal] = useState<string>("")
  const [issueDate, setIssueDate] = useState<string>(today)
  const [dueDate, setDueDate] = useState<string>(defaultDue)
  const [status, setStatus] = useState<string>("Unpaid")
  const [submitting, setSubmitting] = useState(false)

  // Auto calculate total when quantity or amount changes
  const handleQuantityChange = (qVal: string) => {
    setQuantity(qVal)
    const q = parseFloat(qVal) || 0
    const a = parseFloat(amount) || 0
    if (a > 0) {
      setTotal((q * a).toFixed(2))
    }
  }

  const handleAmountChange = (aVal: string) => {
    setAmount(aVal)
    const q = parseFloat(quantity) || 0
    const a = parseFloat(aVal) || 0
    if (q > 0) {
      setTotal((q * a).toFixed(2))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customer.trim()) {
      notify("Customer name is required.")
      return
    }

    const qNum = parseFloat(quantity) || 1
    const aNum = parseFloat(amount) || 0
    const tNum = parseFloat(total) || qNum * aNum
    const invNumber = `INV-${Math.floor(1000 + Math.random() * 9000)}`

    const newRow: Row = {
      Invoice: invNumber,
      Customer: customer.trim(),
      Phone: phone.trim() || "—",
      Workshop: workshop.trim() || "AutoCare Workshop",
      "Work order": workOrder.trim() || "—",
      Quantity: qNum,
      Amount: money(aNum),
      Total: money(tNum),
      Issued: issueDate,
      "Due date": dueDate,
      Status: status,
    }

    setSubmitting(true)
    try {
      await fetchBackendApi("invoices", {
        method: "POST",
        body: JSON.stringify({
          customerName: customer.trim(),
          customerPhone: phone.trim(),
          workshopName: workshop.trim(),
          workOrderNumber: workOrder.trim(),
          quantity: qNum,
          amount: aNum,
          total: tNum,
          issuedAt: issueDate,
          dueAt: dueDate,
          status,
        }),
      }).catch(() => null)
    } finally {
      setSubmitting(false)
      onSave(newRow)
      notify(`Invoice ${invNumber} created for ${customer}.`)
    }
  }

  return (
    <Modal title="Create Customer Invoice" onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <p className="muted" style={{ marginTop: "-6px", marginBottom: "14px" }}>
          Issue an operational invoice with customer, workshop, pricing, and due date details.
        </p>

        {/* SECTION 1: Customer Information */}
        <div style={{ marginBottom: "14px" }}>
          <h4 style={{ fontSize: "11px", fontWeight: 700, color: "#8b909a", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
            Customer Information
          </h4>
          <div className="form-grid">
            <label>
              Customer Name *
              <input
                type="text"
                required
                placeholder="e.g. Ali Hassan"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
              />
            </label>
            <label>
              Customer Phone *
              <input
                type="tel"
                required
                placeholder="e.g. 0300 1234567"
                value={phone}
                onKeyDown={(e) => {
                  if (
                    !/[0-9+\s()-]/.test(e.key) &&
                    !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)
                  ) {
                    e.preventDefault()
                  }
                }}
                onInput={(e) => {
                  e.currentTarget.value = e.currentTarget.value.replace(/[^0-9+\s()-]/g, "")
                }}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* SECTION 2: Workshop & Job Details */}
        <div style={{ marginBottom: "14px" }}>
          <h4 style={{ fontSize: "11px", fontWeight: 700, color: "#8b909a", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
            Workshop & Job Reference
          </h4>
          <div className="form-grid">
            <label>
              Workshop Name *
              <input
                type="text"
                required
                placeholder="e.g. AutoCare Workshop"
                value={workshop}
                onChange={(e) => setWorkshop(e.target.value)}
              />
            </label>
            <label>
              Work Order / Job Reference
              <input
                type="text"
                placeholder="e.g. WO-2024-001 (or Direct Sale)"
                value={workOrder}
                onChange={(e) => setWorkOrder(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* SECTION 3: Dates */}
        <div style={{ marginBottom: "14px" }}>
          <h4 style={{ fontSize: "11px", fontWeight: 700, color: "#8b909a", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
            Invoice Schedule (Calendar Picker)
          </h4>
          <div className="form-grid">
            <label>
              Issue Date (Click to open calendar) *
              <input
                type="date"
                required
                value={issueDate}
                onKeyDown={(e) => {
                  if (e.key !== "Tab") {
                    e.preventDefault()
                  }
                }}
                onClick={(e) => {
                  try {
                    ;(e.currentTarget as any).showPicker?.()
                  } catch {}
                }}
                onChange={(e) => setIssueDate(e.target.value)}
                style={{ cursor: "pointer" }}
              />
            </label>
            <label>
              Due Date (Click to open calendar) *
              <input
                type="date"
                required
                value={dueDate}
                onKeyDown={(e) => {
                  if (e.key !== "Tab") {
                    e.preventDefault()
                  }
                }}
                onClick={(e) => {
                  try {
                    ;(e.currentTarget as any).showPicker?.()
                  } catch {}
                }}
                onChange={(e) => setDueDate(e.target.value)}
                style={{ cursor: "pointer" }}
              />
            </label>
          </div>
        </div>

        {/* SECTION 4: Quantity & Pricing */}
        <div style={{ marginBottom: "14px" }}>
          <h4 style={{ fontSize: "11px", fontWeight: 700, color: "#8b909a", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: "8px" }}>
            Quantity & Financial Amounts
          </h4>
          <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <label>
              Quantity *
              <input
                type="number"
                step="1"
                min="1"
                required
                placeholder="1"
                value={quantity}
                onKeyDown={(e) => {
                  if (["e", "E", "+", "-", "."].includes(e.key)) {
                    e.preventDefault()
                  }
                }}
                onChange={(e) => handleQuantityChange(e.target.value)}
              />
            </label>
            <label>
              Unit Amount (PKR) *
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={amount}
                onKeyDown={(e) => {
                  if (["e", "E", "+", "-"].includes(e.key)) {
                    e.preventDefault()
                  }
                }}
                onChange={(e) => handleAmountChange(e.target.value)}
              />
            </label>
            <label>
              Total (PKR) *
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={total}
                onKeyDown={(e) => {
                  if (["e", "E", "+", "-"].includes(e.key)) {
                    e.preventDefault()
                  }
                }}
                onChange={(e) => setTotal(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* SECTION 5: Status */}
        <div style={{ marginBottom: "18px" }}>
          <label>
            Invoice Status *
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Unpaid">Unpaid (Awaiting Payment)</option>
              <option value="Paid">Paid (Settled)</option>
              <option value="Draft">Draft</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Overdue">Overdue</option>
            </select>
          </label>
        </div>

        <div className="form-actions">
          <Button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={submitting}>
            {submitting ? "Creating..." : "Save Invoice"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
