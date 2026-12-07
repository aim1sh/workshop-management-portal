import type { Booking, Row } from "../data"

export const DEFAULT_DATE = "2024-10-24"
export const DEMO_DATE = DEFAULT_DATE
export function bookingConflict(
  bookings: Booking[],
  candidate: Pick<Booking, "time" | "date" | "technician">,
  excludeId?: string,
) {
  const minutes = (time: string) => {
    const [hour, minute] = time.split(":").map(Number)
    return hour * 60 + minute
  }
  return bookings.some(
    (b) =>
      b.id !== excludeId &&
      !["Cancelled", "No-show"].includes(b.status) &&
      b.technician === candidate.technician &&
      (b.date || DEFAULT_DATE) === (candidate.date || DEFAULT_DATE) &&
      Math.abs(minutes(b.time) - minutes(candidate.time)) < 45,
  )
}

export const demoPayments: Array<{
  id: string
  invoice: string
  amount: number
  date: string
  method: string
}> = [
  {
    id: "PAY-501",
    invoice: "INV-3021",
    amount: 8500,
    date: "24 Oct 2024",
    method: "Cash",
  },
]

export function deriveStatusFromPayments(
  invoiceRef: string,
  total: number,
  payments: Array<{ invoice: string; amount: number }> = demoPayments,
  currentStatus = "Issued",
): string {
  const normStatus = (currentStatus || "").toLowerCase()
  if (normStatus === "draft") return "Draft"
  if (normStatus === "void" || normStatus === "voided") return "Void"

  const paid = payments
    .filter((p) => p.invoice === invoiceRef)
    .reduce((sum, p) => sum + p.amount, 0)

  if (paid >= total && total > 0) return "Paid"
  if (paid > 0) return "Partially Paid"
  return "Unpaid"
}

export function financeSummary(
  invoices: Row[],
  todayOnly = false,
  payments?: Array<{ invoice: string; amount: number }>,
) {
  const now = new Date()
  const todayGb = now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`

  const issued = invoices.filter((r) => {
    if (["Draft", "Void", "Voided"].includes(String(r.Status))) return false
    if (!todayOnly) return true
    const issuedStr = String(r.Issued || r.date || "")
    return issuedStr.includes(todayGb) || issuedStr.startsWith(todayIso)
  })
  const invoiced = issued.reduce(
    (sum, r) => sum + Number(String(r.Amount || 0).replace(/[^0-9.]/g, "")),
    0,
  )
  const collected = issued.reduce((sum, r) => {
    const rowAmount = Number(String(r.Amount || 0).replace(/[^0-9.]/g, "") || 0)
    if (r.Paid !== undefined && r.Paid !== null && r.Paid !== "") {
      return sum + Number(String(r.Paid).replace(/[^0-9.]/g, "") || 0)
    }
    if (String(r.Status).toLowerCase() === "paid") {
      return sum + rowAmount
    }
    if (payments && payments.length > 0) {
      const pAmount = payments
        .filter((p) => p.invoice === r.Invoice || p.invoice === r.id)
        .reduce((s, p) => s + p.amount, 0)
      return sum + pAmount
    }
    return sum
  }, 0)
  return { invoiced, collected, outstanding: Math.max(0, invoiced - collected) }
}

// Workflow actions deliberately stop at authorization-dependent or blocked stages.
export function canAdvance(status: string) {
  return !["Awaiting Approval", "Waiting for Parts", "Delivered"].includes(
    status,
  )
}
