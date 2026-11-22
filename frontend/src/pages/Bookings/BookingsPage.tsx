import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import {
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react"
import { type Booking } from "../../data"
import { Badge, Button, Modal, PageHeading, FilterBar } from "../../components/ui"
import { bookingConflict } from "../../domain"

export function BookingsPage({
  bookings,
  setBookings,
  open,
  notify,
  canCreate = true,
}: {
  bookings: Booking[]
  setBookings: (b: Booking[]) => void
  open: (s: string) => void
  notify: (s: string) => void
  canCreate?: boolean
}) {
  const [view, setView] = useState("Agenda")
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState(
    new URLSearchParams(useLocation().search).get("status") || "",
  )
  const [selected, setSelected] = useState<Booking | null>(null)
  const today = new Date()
  const [day, setDay] = useState(today.getDate())
  const [confirm, setConfirm] = useState(false)

  const monthName = today.toLocaleString("en-US", { month: "long" })
  const yearNum = today.getFullYear()
  const todayDay = today.getDate()

  const rows = bookings.filter(
    (b) =>
      (!status || b.status === status) &&
      Object.values(b).join(" ").toLowerCase().includes(search.toLowerCase()),
  )

  function update(next: string) {
    if (!selected) return
    setBookings(
      bookings.map((b) => (b.id === selected.id ? { ...b, status: next } : b)),
    )
    setSelected({ ...selected, status: next })
    notify(`Booking ${next.toLowerCase()}.`)
    setConfirm(false)
  }

  return (
    <>
      <PageHeading
        title="Bookings"
        description="A well-planned day starts with a clear schedule."
      >
        {canCreate !== false && (
          <Link to="/bookings/new">
            <Button variant="primary">
              <Plus size={17} />
              New Booking
            </Button>
          </Link>
        )}
      </PageHeading>
      <div className="card">
        <div className="calendar-toolbar">
          <div>
            <Button
              onClick={() => setDay(Math.max(1, day - 1))}
              aria-label="Previous date"
            >
              <ChevronLeft size={17} />
            </Button>
            <h2>{day} {monthName} {yearNum}</h2>
            <Button
              onClick={() => setDay(Math.min(31, day + 1))}
              aria-label="Next date"
            >
              <ChevronRight size={17} />
            </Button>
            <Button onClick={() => setDay(todayDay)}>Today</Button>
          </div>
          <div className="day-tabs">
            {["Day", "Week", "Month", "Agenda"].map((v) => (
              <button
                key={v}
                className={view === v ? "selected" : ""}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <FilterBar
          search={search}
          setSearch={setSearch}
          status={status}
          setStatus={setStatus}
          statuses={["Pending", "Confirmed", "Checked In", "In Progress", "Cancelled"]}
        />
        {view === "Agenda" ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>TIME</th>
                  <th>ID</th>
                  <th>CUSTOMER</th>
                  <th>PHONE</th>
                  <th>VEHICLE</th>
                  <th>SERVICE</th>
                  <th>TECHNICIAN</th>
                  <th>STATUS</th>
                  <th>SOURCE</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr
                    key={b.id}
                    className="interactive-row"
                    onClick={() => setSelected(b)}
                  >
                    <td>
                      <strong>{b.time}</strong>
                    </td>
                    <td>{b.id}</td>
                    <td>{b.customer}</td>
                    <td>{b.phone}</td>
                    <td>
                      {b.vehicle} · {b.plate}
                    </td>
                    <td>{b.service}</td>
                    <td>{b.technician}</td>
                    <td>
                      <Badge>{b.status}</Badge>
                    </td>
                    <td>{b.source}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty-cell">
                      No appointments scheduled for this day or filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={`calendar-schedule ${view === "Week" ? "week" : ""}`}>
            {(view === "Week"
              ? [
                  "Mon 21",
                  "Tue 22",
                  "Wed 23",
                  "Thu 24",
                  "Fri 25",
                  "Sat 26",
                  "Sun 27",
                ]
              : [`${day} October`]
            ).map((d, i) => (
              <div className="calendar-day" key={d}>
                <h3>{d}</h3>
                {view === "Day" || i === 3 ? (
                  rows.map((b) => (
                    <button
                      className="calendar-booking"
                      key={b.id}
                      onClick={() => setSelected(b)}
                    >
                      <small>{b.time} · 45 min</small>
                      <strong>{b.customer}</strong>
                      <span>
                        {b.vehicle} · {b.service}
                      </span>
                      <Badge>{b.status}</Badge>
                    </button>
                  ))
                ) : (
                  <p className="muted">No appointments</p>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="table-footer">
          {rows.length} appointments · Opening hours 09:00–18:00 · Asia/Karachi
          <span>Workshop calendar</span>
        </div>
      </div>
      {selected && (
        <Modal
          title={`Booking ${selected.id}`}
          onClose={() => {
            setSelected(null)
            setConfirm(false)
          }}
        >
          <div className="form">
            <Badge>{selected.status}</Badge>
            <h3>{selected.customer}</h3>
            <p>
              {selected.vehicle} · {selected.plate}
            </p>
            <div className="detail-grid">
              <div>
                <small>Service</small>
                <strong>{selected.service}</strong>
              </div>
              <div>
                <small>Appointment</small>
                <strong>
                  {selected.date || "Today"} · {selected.time}
                </strong>
              </div>
              <div>
                <small>Assigned to</small>
                <strong>{selected.technician}</strong>
              </div>
              <div>
                <small>Contact</small>
                <strong>{selected.phone}</strong>
              </div>
            </div>
            <p className="muted">
              Source: {selected.source}.
            </p>
            {confirm ? (
              <div className="warning-box">
                <p>Cancel this appointment?</p>
                <Button onClick={() => update("Cancelled")}>Confirm cancellation</Button>
                <Button onClick={() => setConfirm(false)}>Keep booking</Button>
              </div>
            ) : (
              <div className="form-actions">
                {selected.status === "Pending" && (
                  <Button variant="primary" onClick={() => update("Confirmed")}>
                    Accept request
                  </Button>
                )}
                {selected.status === "Confirmed" && (
                  <Button variant="primary" onClick={() => update("Checked In")}>
                    Check in vehicle
                  </Button>
                )}
                {!["Cancelled", "In Progress"].includes(selected.status) && (
                  <Button onClick={() => setConfirm(true)}>Cancel booking</Button>
                )}
              </div>
            )}
            <label>
              Reschedule time
              <input
                type="time"
                min="09:00"
                max="17:00"
                defaultValue={selected.time}
                onBlur={(e) => {
                  if (e.target.value !== selected.time) {
                    if (
                      bookingConflict(
                        bookings,
                        { ...selected, time: e.target.value },
                        selected.id,
                      )
                    ) {
                      notify("Conflict: this technician already has a booking.")
                      return
                    }
                    const next = { ...selected, time: e.target.value }
                    setBookings(
                      bookings.map((b) => (b.id === selected.id ? next : b)),
                    )
                    setSelected(next)
                    notify("Appointment rescheduled.")
                  }
                }}
              />
            </label>
          </div>
        </Modal>
      )}
    </>
  )
}
