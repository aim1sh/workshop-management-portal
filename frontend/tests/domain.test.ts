import { test } from "node:test"
import assert from "node:assert/strict"
import { bookingConflict, canAdvance, financeSummary } from "../src/domain"
import type { Booking, Row } from "../src/data"

const fixtureBookings: Booking[] = [
  {
    id: "BK-1048",
    customer: "Ahmed Khan",
    phone: "0300 1234567",
    vehicle: "Toyota Corolla",
    plate: "LEA-2847",
    service: "Oil & filter change",
    time: "09:00",
    technician: "Ali Raza",
    status: "Checked In",
    source: "PitPerks",
  },
  {
    id: "BK-1049",
    customer: "Sara Malik",
    phone: "0321 7654321",
    vehicle: "Honda Civic",
    plate: "LEB-9132",
    service: "Brake inspection",
    time: "09:30",
    technician: "Usman Shah",
    status: "In Progress",
    source: "Manual",
  },
]

const fixtureInvoices: Row[] = [
  { Invoice: "INV-3021", Customer: "Ahmed Khan", Amount: "PKR 8,500", Status: "Paid", Issued: "24 Oct 2024" },
  { Invoice: "INV-3022", Customer: "Sara Malik", Amount: "PKR 24,500", Status: "Unpaid", Issued: "24 Oct 2024" },
  { Invoice: "INV-3023", Customer: "Bilal Ahmed", Amount: "PKR 18,500", Status: "Draft", Issued: "24 Oct 2024" },
  { Invoice: "INV-3024", Customer: "Fatima Asif", Amount: "PKR 42,000", Status: "Overdue", Issued: "24 Oct 2024" },
]

const fixturePayments = [
  { id: "PAY-501", invoice: "INV-3021", amount: 8500, date: "24 Oct 2024", method: "Cash" },
]

test("booking overlaps are checked by technician and date", () => {
  assert.equal(
    bookingConflict(fixtureBookings, { time: "09:30", technician: "Ali Raza" }),
    true,
  )
  assert.equal(
    bookingConflict(fixtureBookings, { time: "12:00", technician: "Ali Raza" }),
    false,
  )
  assert.equal(
    bookingConflict(fixtureBookings, {
      time: "09:00",
      technician: "Ali Raza",
      date: "2024-10-25",
    }),
    false,
  )
  assert.equal(
    bookingConflict(
      fixtureBookings,
      { time: "09:00", technician: "Ali Raza" },
      "BK-1048",
    ),
    false,
  )
})

test("customer approval and parts blockers stop workflow progression", () => {
  assert.equal(canAdvance("Awaiting Approval"), false)
  assert.equal(canAdvance("Waiting for Parts"), false)
  assert.equal(canAdvance("Delivered"), false)
  assert.equal(canAdvance("Quality Check"), true)
})

test("draft invoices are excluded and paid totals come from payment events", () => {
  assert.deepEqual(financeSummary(fixtureInvoices, false, fixturePayments), {
    invoiced: 75000,
    collected: 8500,
    outstanding: 66500,
  })
  const fakePaid = [
    ...fixtureInvoices,
    {
      Invoice: "FAKE",
      Amount: "PKR 50,000",
      Status: "Paid",
      Issued: "24 Oct 2024",
    },
  ]
  assert.equal(financeSummary(fakePaid, false, fixturePayments).collected, 8500)
})

test("booking records validate against customer and vehicle data shapes", () => {
  fixtureBookings.forEach((b) => {
    assert.ok(b.customer && b.customer.length > 0)
    assert.ok(b.plate && b.plate.length > 0)
    assert.ok(b.technician && b.technician.length > 0)
  })
})
