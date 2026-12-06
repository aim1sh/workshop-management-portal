import { useState, useMemo } from "react"
import { Link, useLocation } from "react-router-dom"
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar,
  Clock,
  Car,
  FilterX,
  Search,
  ExternalLink,
} from "lucide-react"
import { type Booking } from "../../data"
import { Badge, Button, PageHeading, FilterBar } from "../../components/ui"
import { BookingStatusCards } from "./BookingStatusCards"
import { BookingDrawer } from "./BookingDrawer"
import { fetchBackendApi } from "../../api/client"

type SortField = "createdAt" | "time" | "id" | "customer" | "status"
type SortOrder = "asc" | "desc"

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
  const [cursorDate, setCursorDate] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), today.getDate()),
  )

  // Default sorting: Newest created booking first (createdAt desc)
  const [sortField, setSortField] = useState<SortField>("createdAt")
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc")

  const toIsoDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

  const getBookingIsoDate = (b: Booking) => {
    if (b.date) return String(b.date).slice(0, 10)
    if (b.createdAt) return String(b.createdAt).slice(0, 10)
    return toIsoDate(today)
  }

  const cursorYear = cursorDate.getFullYear()
  const cursorMonth = cursorDate.getMonth()
  const cursorDay = cursorDate.getDate()
  const monthName = cursorDate.toLocaleString("en-US", { month: "long" })

  // Monday-first week days for the active cursorDate
  const weekDays = useMemo(() => {
    const mondayOffset = (cursorDate.getDay() + 6) % 7
    return Array.from({ length: 7 }, (_, i) => {
      return new Date(cursorYear, cursorMonth, cursorDay - mondayOffset + i)
    })
  }, [cursorYear, cursorMonth, cursorDay])

  const shiftCursor = (delta: number) => {
    if (view === "Month") {
      setCursorDate(new Date(cursorYear, cursorMonth + delta, 1))
    } else if (view === "Week") {
      setCursorDate(new Date(cursorYear, cursorMonth, cursorDay + delta * 7))
    } else {
      setCursorDate(new Date(cursorYear, cursorMonth, cursorDay + delta))
    }
  }

  const toolbarHeading =
    view === "Month"
      ? `${monthName} ${cursorYear}`
      : view === "Week"
        ? `${weekDays[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
        : `${cursorDay} ${monthName} ${cursorYear}`

  // Toggle sort handler
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      // Toggle ascending / descending
      setSortOrder(sortOrder === "asc" ? "desc" : "asc")
    } else {
      setSortField(field)
      // For createdAt, default to newest first (desc); for names/times, default to asc
      setSortOrder(field === "createdAt" ? "desc" : "asc")
    }
  }

  // Filtered and Sorted Rows
  const rows = useMemo(() => {
    let result = bookings.filter((b) => {
      // Status filter
      if (status && b.status.toLowerCase() !== status.toLowerCase()) {
        return false
      }
      // Search filter across customer, vehicle, plate, service, phone, id, technician
      if (search) {
        const query = search.toLowerCase()
        const match =
          b.customer?.toLowerCase().includes(query) ||
          b.vehicle?.toLowerCase().includes(query) ||
          b.plate?.toLowerCase().includes(query) ||
          b.service?.toLowerCase().includes(query) ||
          b.phone?.toLowerCase().includes(query) ||
          b.id?.toLowerCase().includes(query) ||
          b.technician?.toLowerCase().includes(query)
        if (!match) return false
      }
      return true
    })

    // Apply sorting
    result.sort((a, b) => {
      let comparison = 0

      switch (sortField) {
        case "createdAt": {
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
          if (timeA !== timeB) {
            comparison = timeA - timeB
          } else {
            // Secondary tie-breaker by numeric ID or sequence
            comparison = (a.id || "").localeCompare(b.id || "", undefined, {
              numeric: true,
            })
          }
          break
        }
        case "time": {
          // Pure appointment time string (e.g. "09:30" vs "14:00")
          comparison = (a.time || "").localeCompare(b.time || "")
          break
        }
        case "id": {
          comparison = (a.id || "").localeCompare(b.id || "", undefined, {
            numeric: true,
          })
          break
        }
        case "customer": {
          comparison = (a.customer || "").localeCompare(b.customer || "")
          break
        }
        case "status": {
          comparison = (a.status || "").localeCompare(b.status || "")
          break
        }
        default:
          comparison = 0
      }

      return sortOrder === "asc" ? comparison : -comparison
    })

    return result
  }, [bookings, status, search, sortField, sortOrder])

  // Handle status update from drawer
  const handleUpdateStatus = async (bookingId: string, nextStatus: string) => {
    try {
      const res = await fetchBackendApi<any>(`bookings/${bookingId}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          notes: `Status changed to ${nextStatus}`,
        }),
      })

      const updatedBooking =
        res?.booking ||
        (res?.id
          ? res
          : {
              ...(selected || bookings.find((b) => b.id === bookingId)!),
              status: nextStatus,
            })

      setBookings(
        bookings.map((b) => (b.id === bookingId ? { ...b, ...updatedBooking } : b)),
      )

      if (selected && selected.id === bookingId) {
        setSelected({ ...selected, ...updatedBooking })
      }

      notify(`Booking marked as ${nextStatus.toLowerCase()}.`)
    } catch (err: any) {
      notify(err.message || "Failed to update booking status.")
    }
  }

  // Helper for sort indicators
  const renderSortIndicator = (field: SortField) => {
    if (sortField !== field) {
      return (
        <ArrowUpDown
          size={12}
          className="inline ml-1 text-slate-350 hover:text-slate-600 transition-colors"
        />
      )
    }
    return sortOrder === "asc" ? (
      <ArrowUp size={12} className="inline ml-1 text-[#ee703d] font-bold" />
    ) : (
      <ArrowDown size={12} className="inline ml-1 text-[#ee703d] font-bold" />
    )
  }

  const formatCreationDate = (iso?: string) => {
    if (!iso) return "—"
    try {
      const d = new Date(iso)
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch {
      return iso
    }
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

      {/* 1. Booking Status Summary Flashcards */}
      <BookingStatusCards
        bookings={bookings}
        selectedStatus={status}
        onSelectStatus={(st) => setStatus(st)}
      />

      <div className="card shadow-2xs border border-slate-200/90">
        {/* Calendar Navigation Toolbar */}
        <div className="calendar-toolbar">
          <div className="flex items-center gap-1.5">
            <Button
              onClick={() => shiftCursor(-1)}
              aria-label={view === "Month" ? "Previous month" : view === "Week" ? "Previous week" : "Previous date"}
            >
              <ChevronLeft size={17} />
            </Button>
            <h2>{toolbarHeading}</h2>
            <Button
              onClick={() => shiftCursor(1)}
              aria-label={view === "Month" ? "Next month" : view === "Week" ? "Next week" : "Next date"}
            >
              <ChevronRight size={17} />
            </Button>
            <Button onClick={() => setCursorDate(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}>
              Today
            </Button>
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

        {/* Filters and Search Bar */}
        <FilterBar
          search={search}
          setSearch={setSearch}
          status={status}
          setStatus={setStatus}
          statuses={[
            "Pending",
            "Confirmed",
            "Checked In",
            "In Progress",
            "Completed",
            "Cancelled",
          ]}
        />

        {/* View Renderers */}
        {view === "Agenda" ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th
                    onClick={() => handleSort("time")}
                    className="cursor-pointer select-none hover:text-slate-800 transition-colors"
                    title="Click to sort by appointment time"
                  >
                    <span>TIME</span>
                    {renderSortIndicator("time")}
                  </th>
                  <th
                    onClick={() => handleSort("id")}
                    className="cursor-pointer select-none hover:text-slate-800 transition-colors"
                    title="Click to sort by Booking ID"
                  >
                    <span>ID</span>
                    {renderSortIndicator("id")}
                  </th>
                  <th
                    onClick={() => handleSort("customer")}
                    className="cursor-pointer select-none hover:text-slate-800 transition-colors"
                    title="Click to sort by customer name"
                  >
                    <span>CUSTOMER</span>
                    {renderSortIndicator("customer")}
                  </th>
                  <th>PHONE</th>
                  <th>VEHICLE</th>
                  <th>SERVICE</th>
                  <th>TECHNICIAN</th>
                  <th
                    onClick={() => handleSort("status")}
                    className="cursor-pointer select-none hover:text-slate-800 transition-colors"
                    title="Click to sort by status"
                  >
                    <span>STATUS</span>
                    {renderSortIndicator("status")}
                  </th>
                  <th
                    onClick={() => handleSort("createdAt")}
                    className="cursor-pointer select-none hover:text-slate-800 transition-colors"
                    title="Click to sort by creation date (newest first)"
                  >
                    <span>CREATED</span>
                    {renderSortIndicator("createdAt")}
                  </th>
                  <th>SOURCE</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr
                    key={b.id}
                    className="interactive-row hover:bg-slate-50/80 cursor-pointer transition-colors"
                    onClick={() => setSelected(b)}
                  >
                    <td>
                      <strong className="text-slate-850 font-mono text-xs">
                        {b.time}
                      </strong>
                    </td>
                    <td>
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {b.id}
                      </span>
                    </td>
                    <td>
                      <strong className="text-slate-850 text-xs">
                        {b.customer}
                      </strong>
                    </td>
                    <td className="text-xs font-mono text-slate-600">
                      {b.phone}
                    </td>
                    <td className="text-xs">
                      <span className="font-medium text-slate-800">{b.vehicle}</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="font-mono text-[11px] font-semibold text-slate-600 px-1.5 py-0.5 bg-slate-100 rounded border border-slate-200">
                        {b.plate}
                      </span>
                    </td>
                    <td className="text-xs text-slate-750 font-medium">
                      {b.service}
                    </td>
                    <td className="text-xs text-slate-700">
                      {b.technician || "Unassigned"}
                    </td>
                    <td>
                      <Badge>{b.status}</Badge>
                    </td>
                    <td className="text-[11px] text-slate-500 whitespace-nowrap">
                      {formatCreationDate(b.createdAt)}
                    </td>
                    <td className="text-xs text-slate-500 capitalize">
                      {b.source || "Manual"}
                    </td>
                  </tr>
                ))}

                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="empty-cell py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FilterX size={28} className="text-slate-400" />
                        <strong className="text-slate-700 text-sm">
                          No matching bookings found
                        </strong>
                        <p className="text-slate-400 text-xs max-w-sm">
                          {status || search
                            ? "Try adjusting or clearing your filters to see more workshop bookings."
                            : "There are currently no bookings scheduled."}
                        </p>
                        {(status || search) && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatus("")
                              setSearch("")
                            }}
                            className="mt-2 text-xs font-semibold text-[#ee703d] hover:underline cursor-pointer"
                          >
                            Reset all filters
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : view === "Month" ? (
          <div className="p-4">
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-400 pb-2 border-b border-slate-100 uppercase tracking-wider">
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
              <span>Sun</span>
            </div>
            <div className="grid grid-cols-7 gap-2 pt-2">
              {(() => {
                const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate()
                const leadingBlanks = (new Date(cursorYear, cursorMonth, 1).getDay() + 6) % 7
                const todayIso = toIsoDate(today)
                const selectedIso = toIsoDate(cursorDate)
                return (
                  <>
                    {Array.from({ length: leadingBlanks }, (_, idx) => (
                      <div key={`blank-${idx}`} className="min-h-[75px] rounded-xl bg-slate-50/40" />
                    ))}
                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                      const cellDate = new Date(cursorYear, cursorMonth, d)
                      const cellIso = toIsoDate(cellDate)
                      const dayBookings = rows.filter((b) => getBookingIsoDate(b) === cellIso)
                      const isSelectedDay = cellIso === selectedIso
                      const isToday = cellIso === todayIso

                      return (
                        <button
                          key={cellIso}
                          type="button"
                          onClick={() => {
                            setCursorDate(cellDate)
                            setView("Day")
                          }}
                          className={`
                            min-h-[75px] p-2 rounded-xl border text-left flex flex-col justify-between transition-all
                            ${
                              isSelectedDay
                                ? "border-[#ee703d] bg-orange-50/40 ring-1 ring-[#ee703d]"
                                : isToday
                                  ? "border-slate-300 bg-slate-50/70 hover:bg-slate-50"
                                  : "border-slate-150 bg-white hover:bg-slate-50"
                            }
                          `}
                        >
                          <span
                            className={`text-xs font-bold ${
                              isSelectedDay ? "text-[#ee703d]" : "text-slate-700"
                            }`}
                          >
                            {d}
                          </span>

                          {dayBookings.length > 0 && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 truncate block mt-1">
                              {dayBookings.length} booking{dayBookings.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </>
                )
              })()}
            </div>
          </div>
        ) : (
          <div className={`calendar-schedule ${view === "Week" ? "week" : ""}`}>
            {(view === "Week" ? weekDays : [cursorDate]).map((colDate) => {
              const colIso = toIsoDate(colDate)
              const dayBookings = rows.filter((b) => getBookingIsoDate(b) === colIso)
              const colHeading =
                view === "Week"
                  ? colDate.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })
                  : `${colDate.getDate()} ${colDate.toLocaleString("en-US", { month: "long" })}`
              return (
                <div className="calendar-day" key={colIso}>
                  <h3>{colHeading}</h3>
                  {dayBookings.length > 0 ? (
                    dayBookings.map((b) => (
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
              )
            })}
          </div>
        )}

        <div className="table-footer flex items-center justify-between text-xs text-slate-500 p-3.5 border-t border-slate-150">
          <div>
            Showing <strong>{rows.length}</strong> of{" "}
            <strong>{bookings.length}</strong> bookings · Hours 09:00–18:00 · Asia/Karachi
          </div>
          <span className="font-medium text-slate-400">AutoCare Workshop Portal</span>
        </div>
      </div>

      {/* 3. Left-Side Slide-Out Drawer (Replaces old modal) */}
      <BookingDrawer
        booking={selected}
        onClose={() => setSelected(null)}
        onUpdateStatus={handleUpdateStatus}
      />
    </>
  )
}
