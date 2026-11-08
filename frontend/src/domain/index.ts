import type { Booking, Row } from "../data"

export const DEMO_DATE = "2024-10-24"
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
      (b.date || DEMO_DATE) === (candidate.date || DEMO_DATE) &&
      Math.abs(minutes(b.time) - minutes(candidate.time)) < 45,
  )
}

export const demoPayments = [
  {
    id: "PAY-501",
    invoice: "INV-3021",
    amount: 8500,
    date: "24 Oct 2024",
    method: "Cash",
  },
]
export function financeSummary(invoices: Row[], todayOnly = false) {
  const issued = invoices.filter(
    (r) =>
      !["Draft", "Voided"].includes(String(r.Status)) &&
      (!todayOnly || r.Issued === "24 Oct 2024"),
  )
  const invoiced = issued.reduce(
    (sum, r) => sum + Number(String(r.Amount).replace(/[^0-9.]/g, "")),
    0,
  )
  const collected = demoPayments
    .filter((p) => issued.some((r) => r.Invoice === p.invoice))
    .reduce((sum, p) => sum + p.amount, 0)
  return { invoiced, collected, outstanding: Math.max(0, invoiced - collected) }
}

// Demo actions deliberately stop at authorization-dependent or blocked stages.
export function canAdvance(status: string) {
  return !["Awaiting Approval", "Waiting for Parts", "Delivered"].includes(
    status,
  )
}
