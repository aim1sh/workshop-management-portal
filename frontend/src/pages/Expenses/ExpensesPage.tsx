import { useState } from "react"
import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories, money } from "../../data"
import { Button, Modal } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

export function ExpensesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.expenses
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Expenses"
      section="expenses"
      config={config}
      onAdd={onAdd}
      notify={notify}
      renderAddModal={(onClose, onSave) => (
        <NewExpenseModal onClose={onClose} onSave={onSave} notify={notify} />
      )}
    />
  )
}

function NewExpenseModal({
  onClose,
  onSave,
  notify,
}: {
  onClose: () => void
  onSave: (r: Row) => void
  notify: (s: string) => void
}) {
  const today = new Date().toISOString().split("T")[0]

  const [description, setDescription] = useState("")
  const [category, setCategory] = useState("Utilities")
  const [issueDate, setIssueDate] = useState(today)
  const [amount, setAmount] = useState("")
  const [status, setStatus] = useState("Recorded")
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!description.trim()) {
      notify("Description is required.")
      return
    }

    const aNum = parseFloat(amount) || 0
    if (aNum <= 0) {
      notify("Please enter a valid expense amount.")
      return
    }

    const ref = `EXP-0${Math.floor(100 + Math.random() * 900)}`
    const newRow: Row = {
      Reference: ref,
      Description: description.trim(),
      Category: category,
      "Issue Date": issueDate,
      Amount: money(aNum),
      Status: status,
    }

    setSubmitting(true)
    try {
      await fetchBackendApi("expenses", {
        method: "POST",
        body: JSON.stringify({
          reference: ref,
          description: description.trim(),
          category,
          amount: aNum,
          date: issueDate,
        }),
      }).catch(() => null)
    } finally {
      setSubmitting(false)
      onSave(newRow)
      notify(`Expense ${ref} recorded.`)
    }
  }

  return (
    <Modal title="Record Operating Expense" onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <p className="muted" style={{ marginTop: "-6px", marginBottom: "14px" }}>
          Record an operational workshop expense with complete date, categorization, and amount details.
        </p>

        <div className="form-grid">
          <label>
            Expense Description *
            <input
              type="text"
              required
              placeholder="e.g. Workshop electricity bill & compressor service"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            Expense Category *
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Utilities">Utilities (Power, Water, Gas)</option>
              <option value="Supplies">Shop Supplies & Consumables</option>
              <option value="Maintenance">Equipment Maintenance</option>
              <option value="Rent">Facility Lease & Rent</option>
              <option value="Salaries">Payroll & Contractor Fees</option>
              <option value="General">General Administrative</option>
            </select>
          </label>
        </div>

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
            Expense Amount (PKR) *
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="0.00"
              value={amount}
              onKeyDown={(e) => {
                if (["e", "E", "+", "-"].includes(e.key)) {
                  e.preventDefault()
                }
              }}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
        </div>

        <div style={{ marginBottom: "18px" }}>
          <label>
            Approval / Ledger Status *
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Recorded">Recorded (Pending Review)</option>
              <option value="Approved">Approved (Paid / Settled)</option>
              <option value="Pending">Pending Manager Approval</option>
            </select>
          </label>
        </div>

        <div className="form-actions">
          <Button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={submitting}>
            {submitting ? "Recording..." : "Save Expense"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
