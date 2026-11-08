import { test } from "node:test"
import assert from "node:assert/strict"
import { bookingConflict, canAdvance, financeSummary } from "../src/domain"
import { initialBookings, directories } from "../src/data"

test("booking overlaps are checked by technician and date", () => {
  assert.equal(
    bookingConflict(initialBookings, { time: "09:30", technician: "Ali Raza" }),
    true,
  )
  assert.equal(
    bookingConflict(initialBookings, { time: "12:00", technician: "Ali Raza" }),
    false,
  )
  assert.equal(
    bookingConflict(initialBookings, {
      time: "09:00",
      technician: "Ali Raza",
      date: "2024-10-25",
    }),
    false,
  )
  assert.equal(
    bookingConflict(
      initialBookings,
      { time: "09:00", technician: "Ali Raza" },
      "BK-1048",
    ),
    false,
  )
})
test("customer approval and parts blockers stop demo progression", () => {
  assert.equal(canAdvance("Awaiting Approval"), false)
  assert.equal(canAdvance("Waiting for Parts"), false)
  assert.equal(canAdvance("Delivered"), false)
  assert.equal(canAdvance("Quality Check"), true)
})
test("draft invoices are excluded and paid totals come from payment events", () => {
  assert.deepEqual(financeSummary(directories.invoices.rows), {
    invoiced: 75000,
    collected: 8500,
    outstanding: 66500,
  })
  const fakePaid = [
    ...directories.invoices.rows,
    {
      Invoice: "FAKE",
      Amount: "PKR 50,000",
      Status: "Paid",
      Issued: "24 Oct 2024",
    },
  ]
  assert.equal(financeSummary(fakePaid).collected, 8500)
})
test("demo references link to existing customers and vehicles", () => {
  const names = directories.customers.rows.map((r) => r.Name)
  const registrations = directories.vehicles.rows.map((r) => r.Registration)
  initialBookings.forEach((b) => {
    assert.ok(names.includes(b.customer))
    assert.ok(registrations.includes(b.plate))
  })
})
