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
}> = []

export function financeSummary(
  invoices: Row[],
  todayOnly = false,
  payments: Array<{ invoice: string; amount: number }> = demoPayments,
) {
  const issued = invoices.filter(
    (r) =>
      !["Draft", "Voided"].includes(String(r.Status)) &&
      (!todayOnly || r.Issued === "24 Oct 2024"),
  )
  const invoiced = issued.reduce(
    (sum, r) => sum + Number(String(r.Amount).replace(/[^0-9.]/g, "")),
    0,
  )
  const collected = payments
    .filter((p) => issued.some((r) => r.Invoice === p.invoice))
    .reduce((sum, p) => sum + p.amount, 0)
  return { invoiced, collected, outstanding: Math.max(0, invoiced - collected) }
}

// Workflow actions deliberately stop at authorization-dependent or blocked stages.
export function canAdvance(status: string) {
  return !["Awaiting Approval", "Waiting for Parts", "Delivered"].includes(
    status,
  )
}
