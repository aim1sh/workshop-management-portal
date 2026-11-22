import React, { useState, useEffect } from "react"
import { useParams, Link, useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  Calendar,
  Clock,
  User,
  Car,
  Wrench,
  Receipt,
  History,
  Phone,
  Copy,
  Check,
  Printer,
  Edit3,
  Save,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileText,
  UserCheck,
  ChevronRight,
  ShieldAlert,
} from "lucide-react"
import { type Booking, money } from "../../data"
import { Badge, Button } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"
import { bookingConflict } from "../../domain"

interface BookingDetailPageProps {
  bookings: Booking[]
  setBookings: (b: Booking[]) => void
  notify: (msg: string) => void
  currentUser?: any
  technicians?: string[]
}

export function BookingDetailPage({
  bookings,
  setBookings,
  notify,
  currentUser,
  technicians = ["Tariq Mehmood", "Zeeshan Ali", "Farhan Saeed", "Ali Hassan", "Hamza Riaz"],
}: BookingDetailPageProps) {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [booking, setBooking] = useState<Booking | null>(() => {
    return bookings.find((b) => b.id === id || b.dbId === id) || null
  })
  const [loading, setLoading] = useState(!booking)
  const [copiedPhone, setCopiedPhone] = useState(false)
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [internalNotes, setInternalNotes] = useState(booking?.internalNotes || "")
  const [isRescheduling, setIsRescheduling] = useState(false)
  const [rescheduleTime, setRescheduleTime] = useState(booking?.time || "10:00")
  const [rescheduleDate, setRescheduleDate] = useState(booking?.date || "")
  const [isReassigning, setIsReassigning] = useState(false)
  const [selectedTech, setSelectedTech] = useState(booking?.technician || "")
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [cancelReason, setCancelReason] = useState("")
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)

  // Fetch full booking data from backend (including DB timeline and invoices)
  useEffect(() => {
    if (!id) return
    setLoading(true)
    fetchBackendApi<Booking>(`bookings/${id}`)
      .then((data) => {
        if (data && data.id) {
          setBooking(data)
          setInternalNotes(data.internalNotes || "")
          setRescheduleTime(data.time || "10:00")
          setRescheduleDate(data.date || "")
          setSelectedTech(data.technician || "")
        }
      })
      .catch((err) => {
        console.error("Error fetching booking details:", err)
        // Fallback to local booking if found
        const local = bookings.find((b) => b.id === id || b.dbId === id)
        if (local) {
          setBooking(local)
          setInternalNotes(local.internalNotes || "")
          setRescheduleTime(local.time || "10:00")
          setSelectedTech(local.technician || "")
        }
      })
      .finally(() => {
        setLoading(false)
      })
  }, [id])

  if (loading) {
    return (
      <div className="p-8 text-center">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-slate-300 border-t-[#ee703d] mb-3" />
        <p className="text-slate-500 text-sm">Loading booking details...</p>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center">
        <AlertTriangle size={48} className="mx-auto text-amber-500 mb-4" />
        <h2 className="text-xl font-bold text-slate-800 mb-2">Booking Not Found</h2>
        <p className="text-slate-500 text-sm mb-6">
          The booking reference "{id}" could not be located in the system.
        </p>
        <Link to="/bookings">
          <Button variant="primary">
            <ArrowLeft size={16} />
            Back to Bookings
          </Button>
        </Link>
      </div>
    )
  }

  const handleCopyPhone = () => {
    if (booking.phone) {
      navigator.clipboard.writeText(booking.phone)
      setCopiedPhone(true)
      setTimeout(() => setCopiedPhone(false), 2000)
    }
  }

  // Handle status update
  const handleUpdateStatus = async (nextStatus: string, notes?: string) => {
    setIsUpdatingStatus(true)
    try {
      const res = await fetchBackendApi<any>(`bookings/${booking.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          notes: notes || `Status changed to ${nextStatus}`,
        }),
      })

      const updated = res?.booking || (res?.id ? res : { ...booking, status: nextStatus })
      setBooking(updated)
      setBookings(bookings.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)))
      notify(`Booking status updated to ${nextStatus}.`)
      setShowCancelModal(false)
    } catch (err: any) {
      notify(err.message || "Failed to update booking status.")
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  // Save internal notes
  const handleSaveNotes = async () => {
    setIsSavingNotes(true)
    try {
      const res = await fetchBackendApi<any>(`bookings/${booking.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          internalNotes,
        }),
      })
      const updated = res?.booking || { ...booking, internalNotes }
      setBooking(updated)
      setBookings(
        bookings.map((b) =>
          b.id === booking.id ? { ...b, ...updated } : b,
        ),
      )
      notify("Internal notes saved successfully.")
    } catch (err: any) {
      notify(err.message || "Failed to save internal notes.")
    } finally {
      setIsSavingNotes(false)
    }
  }

  // Reassign technician
  const handleReassignTechnician = async () => {
    if (!selectedTech || selectedTech === booking.technician) {
      setIsReassigning(false)
      return
    }

    try {
      const res = await fetchBackendApi<any>(`bookings/${booking.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          technician: selectedTech,
        }),
      })
      const updated = res?.booking || (res?.id ? res : { ...booking, technician: selectedTech })
      setBooking(updated)
      setBookings(bookings.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)))
      notify(`Technician updated to ${selectedTech}.`)
      setIsReassigning(false)
    } catch (err: any) {
      notify(err.message || "Failed to reassign technician.")
    }
  }

  // Reschedule appointment time/date
  const handleReschedule = async () => {
    if (rescheduleTime === booking.time && rescheduleDate === (booking.date || "")) {
      setIsRescheduling(false)
      return
    }

    try {
      const res = await fetchBackendApi<any>(`bookings/${booking.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          time: rescheduleTime,
          date: rescheduleDate || booking.date,
        }),
      })
      const updated =
        res?.booking ||
        (res?.id
          ? res
          : { ...booking, time: rescheduleTime, date: rescheduleDate || booking.date })
      setBooking(updated)
      setBookings(bookings.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)))
      notify("Appointment rescheduled successfully.")
      setIsRescheduling(false)
    } catch (err: any) {
      notify(err.message || "Failed to reschedule appointment.")
    }
  }

  const getStatusBadgeVariant = (st: string) => {
    switch (st) {
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-300"
      case "Confirmed":
        return "bg-blue-100 text-blue-800 border-blue-300"
      case "Checked In":
        return "bg-purple-100 text-purple-800 border-purple-300"
      case "In Progress":
        return "bg-sky-100 text-sky-800 border-sky-300"
      case "Completed":
        return "bg-emerald-100 text-emerald-800 border-emerald-300"
      case "Cancelled":
        return "bg-rose-100 text-rose-800 border-rose-300"
      default:
        return "bg-slate-100 text-slate-800 border-slate-300"
    }
  }

  const formatCreatedAt = (iso?: string) => {
    if (!iso) return "N/A"
    try {
      const d = new Date(iso)
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch {
      return iso
    }
  }

  const timelineEvents = booking.timeline && booking.timeline.length > 0
    ? booking.timeline
    : [
        {
          toStatus: "Pending",
          notes: "Initial booking created",
          changedAt: booking.createdAt || new Date().toISOString(),
          changedBy: "AutoCare Portal",
        },
        ...(booking.status !== "Pending"
          ? [
              {
                toStatus: booking.status,
                notes: `Status transitioned to ${booking.status}`,
                changedAt: booking.updatedAt || new Date().toISOString(),
                changedBy: "Staff",
              },
            ]
          : []),
      ]

  return (
    <div className="pb-12 max-w-6xl mx-auto space-y-6">
      {/* Top Navigation & Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <div className="flex items-center gap-3">
          <Link
            to="/bookings"
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 text-xs font-semibold"
          >
            <ArrowLeft size={15} />
            Back to Bookings
          </Link>
          <div className="h-4 w-px bg-slate-300" />
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold font-heading text-slate-850">
              Booking {booking.id}
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusBadgeVariant(booking.status)}`}
            >
              {booking.status}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <Printer size={15} />
            Print Details
          </button>
        </div>
      </div>

      {/* Workflow Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Booking Actions:
          </span>
          <span className="text-xs text-slate-600">
            Current stage is <strong>{booking.status}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {booking.status === "Pending" && (
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleUpdateStatus("Confirmed")}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
            >
              <CheckCircle2 size={15} />
              Confirm Booking
            </button>
          )}

          {booking.status === "Confirmed" && (
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleUpdateStatus("Checked In")}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
            >
              <UserCheck size={15} />
              Check In Vehicle
            </button>
          )}

          {booking.status === "Checked In" && (
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleUpdateStatus("In Progress")}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
            >
              <Wrench size={15} />
              Start Work
            </button>
          )}

          {booking.status === "In Progress" && (
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => handleUpdateStatus("Completed")}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
            >
              <CheckCircle2 size={15} />
              Mark as Completed
            </button>
          )}

          {!["Cancelled", "Completed"].includes(booking.status) && (
            <button
              type="button"
              disabled={isUpdatingStatus}
              onClick={() => setShowCancelModal(true)}
              className="px-3.5 py-2 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <XCircle size={15} />
              Cancel Booking
            </button>
          )}
        </div>
      </div>

      {/* Main Grid Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Details & Management */}
        <div className="lg:col-span-2 space-y-6">
          {/* Customer & Vehicle Combined Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-150 bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User size={16} className="text-slate-500" />
                <h3 className="font-bold text-slate-800 text-sm">
                  Customer & Vehicle Information
                </h3>
              </div>
              <span className="text-xs text-slate-450 font-mono">
                Source: {booking.source || "Manual Entry"}
              </span>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Customer Column */}
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Customer Details
                </span>
                <div>
                  <h4 className="text-base font-bold text-slate-850">
                    {booking.customer}
                  </h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-slate-600 font-mono">
                      {booking.phone}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPhone}
                      className="p-1 text-slate-400 hover:text-slate-700 transition-colors"
                      title="Copy phone"
                    >
                      {copiedPhone ? (
                        <Check size={12} className="text-emerald-600" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                    <a
                      href={`tel:${booking.phone}`}
                      className="text-[11px] font-semibold text-emerald-600 hover:underline inline-flex items-center gap-0.5 ml-1"
                    >
                      <Phone size={11} /> Call
                    </a>
                  </div>
                  {booking.email && (
                    <p className="text-xs text-slate-500 mt-1">{booking.email}</p>
                  )}
                  {booking.customerId && (
                    <p className="text-[10px] text-slate-400 font-mono mt-1">
                      Customer ID: {booking.customerId}
                    </p>
                  )}
                </div>
              </div>

              {/* Vehicle Column */}
              <div className="space-y-3 border-t sm:border-t-0 sm:border-l border-slate-100 sm:pl-6 pt-4 sm:pt-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Vehicle Specifications
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <Car size={16} className="text-slate-400" />
                    <strong className="text-sm font-bold text-slate-850">
                      {booking.vehicle}
                    </strong>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="px-2.5 py-1 bg-slate-900 text-white font-mono font-bold text-xs rounded-md tracking-wider">
                      {booking.plate}
                    </span>
                    {booking.year && (
                      <span className="text-xs text-slate-600 font-medium">
                        Model Year: {booking.year}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-450 mt-2">
                    Standard Workshop Bay 2 · Mechanical Department
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Appointment Schedule & Technician Assignment */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-150 bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-slate-500" />
                <h3 className="font-bold text-slate-800 text-sm">
                  Schedule & Technician Assignment
                </h3>
              </div>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Reschedule block */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Appointment Slot
                  </span>
                  {!isRescheduling && (
                    <button
                      type="button"
                      onClick={() => setIsRescheduling(true)}
                      className="text-xs font-semibold text-[#ee703d] hover:underline inline-flex items-center gap-1"
                    >
                      <Edit3 size={12} /> Reschedule
                    </button>
                  )}
                </div>

                {isRescheduling ? (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Appointment Date
                      </label>
                      <input
                        type="date"
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="w-full text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Appointment Time
                      </label>
                      <input
                        type="time"
                        value={rescheduleTime}
                        onChange={(e) => setRescheduleTime(e.target.value)}
                        className="w-full text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleReschedule}
                        className="px-3 py-1.5 bg-[#ee703d] hover:bg-[#e06330] text-white rounded text-xs font-medium"
                      >
                        Save Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsRescheduling(false)
                          setRescheduleTime(booking.time)
                        }}
                        className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-2">
                      <Clock size={15} className="text-slate-400" />
                      <strong className="text-sm text-slate-800">
                        {booking.date || "Today"} at {booking.time}
                      </strong>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Allocated Duration: {booking.durationMinutes || 45} minutes
                    </p>
                  </div>
                )}
              </div>

              {/* Technician block */}
              <div className="space-y-3 border-t sm:border-t-0 sm:border-l border-slate-100 sm:pl-6 pt-4 sm:pt-0">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Lead Technician
                  </span>
                  {!isReassigning && (
                    <button
                      type="button"
                      onClick={() => setIsReassigning(true)}
                      className="text-xs font-semibold text-[#ee703d] hover:underline inline-flex items-center gap-1"
                    >
                      <Edit3 size={12} /> Reassign
                    </button>
                  )}
                </div>

                {isReassigning ? (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Select Technician
                    </label>
                    <select
                      value={selectedTech}
                      onChange={(e) => setSelectedTech(e.target.value)}
                      className="w-full text-xs"
                    >
                      <option value="Unassigned">Unassigned</option>
                      {technicians.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleReassignTechnician}
                        className="px-3 py-1.5 bg-[#ee703d] hover:bg-[#e06330] text-white rounded text-xs font-medium"
                      >
                        Confirm Assignment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsReassigning(false)
                          setSelectedTech(booking.technician)
                        }}
                        className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-600">
                        {booking.technician ? booking.technician[0] : "U"}
                      </div>
                      <strong className="text-sm text-slate-800">
                        {booking.technician || "Unassigned"}
                      </strong>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Assigned to Bay 2 service bay queue
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Service Requirements & Customer Complaints */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
            <div className="flex items-center gap-2 text-slate-700">
              <Wrench size={16} className="text-slate-500" />
              <h3 className="font-bold text-sm">Service & Customer Observations</h3>
            </div>

            <div className="space-y-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Requested Service Package
                </span>
                <h4 className="text-sm font-bold text-slate-850">
                  {booking.service}
                </h4>
                {booking.serviceDescription && (
                  <p className="text-xs text-slate-600 mt-0.5">
                    {booking.serviceDescription}
                  </p>
                )}
              </div>

              {booking.customerComplaint && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <span className="text-amber-900 font-bold text-xs block mb-0.5">
                    Customer Reported Symptoms / Complaints:
                  </span>
                  <p className="text-amber-850 text-xs">{booking.customerComplaint}</p>
                </div>
              )}
            </div>
          </div>

          {/* Internal Workshop Notes (Editable) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-700">
                <FileText size={16} className="text-slate-500" />
                <h3 className="font-bold text-sm">Internal Workshop Notes</h3>
              </div>
              <button
                type="button"
                disabled={isSavingNotes}
                onClick={handleSaveNotes}
                className="px-3 py-1.5 bg-[#ee703d] hover:bg-[#e06330] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Save size={13} />
                {isSavingNotes ? "Saving..." : "Save Notes"}
              </button>
            </div>

            <textarea
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Add internal technician notes, required special tools, parts to verify, or customer reminders..."
              rows={3}
              className="w-full text-xs text-slate-700 p-3 rounded-xl border border-slate-200 focus:border-[#ee703d] focus:outline-none"
            />
            <p className="text-[11px] text-slate-450">
              Internal notes are only visible to workshop technicians, service advisors, and directors.
            </p>
          </div>
        </div>

        {/* Right 1 Column: Financial & Activity Timeline */}
        <div className="space-y-6">
          {/* Financial Overview Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-150 bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-slate-500" />
                <h3 className="font-bold text-slate-800 text-sm">
                  Financial Details
                </h3>
              </div>
              {booking.paymentStatus && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    booking.paymentStatus === "Paid"
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      : "bg-amber-100 text-amber-800 border border-amber-200"
                  }`}
                >
                  {booking.paymentStatus}
                </span>
              )}
            </div>

            <div className="p-5 space-y-4">
              <div className="flex justify-between items-baseline pb-3 border-b border-slate-100">
                <span className="text-xs text-slate-500">Estimated Service Cost</span>
                <strong className="text-base font-bold text-slate-850 font-heading">
                  {booking.servicePrice ? money(booking.servicePrice) : "PKR 5,000"}
                </strong>
              </div>

              <div className="flex justify-between items-baseline pb-3 border-b border-slate-100">
                <span className="text-xs text-slate-500">Invoiced Amount</span>
                <strong className="text-sm font-semibold text-slate-750">
                  {booking.invoiceAmount ? money(booking.invoiceAmount) : "Pending completion"}
                </strong>
              </div>

              {booking.invoiceReference && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500">Invoice Ref</span>
                  <span className="font-mono font-medium text-slate-800">
                    {booking.invoiceReference}
                  </span>
                </div>
              )}

              {booking.workOrderReference && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500">Work Order Ref</span>
                  <span className="font-mono font-medium text-slate-800">
                    {booking.workOrderReference}
                  </span>
                </div>
              )}

              <p className="text-[11px] text-slate-450 pt-1">
                Final billing is finalized upon job completion and cashier invoice issuance.
              </p>
            </div>
          </div>

          {/* Activity Timeline Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-150 bg-slate-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History size={16} className="text-slate-500" />
                <h3 className="font-bold text-slate-800 text-sm">
                  Booking Audit History
                </h3>
              </div>
            </div>

            <div className="p-5">
              <div className="relative pl-4 space-y-4 border-l-2 border-slate-200">
                {timelineEvents.map((evt, idx) => (
                  <div key={evt.id || idx} className="relative">
                    <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-[#ee703d] ring-4 ring-white" />
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-bold text-slate-800">
                        {evt.toStatus}
                      </strong>
                      <span className="text-[10px] text-slate-450">
                        {formatCreatedAt(evt.changedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {evt.notes || `Booking marked as ${evt.toStatus}`}
                    </p>
                    {evt.changedBy && (
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        By {evt.changedBy}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Cancellation */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 text-rose-600 mb-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 flex items-center justify-center">
                <AlertTriangle size={20} />
              </div>
              <h3 className="text-base font-bold text-slate-850">
                Cancel Booking {booking.id}?
              </h3>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Are you sure you want to cancel this booking for{" "}
              <strong>{booking.customer}</strong>? This action will free up the technician slot
              and mark the appointment as cancelled.
            </p>

            <div className="mb-4">
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Reason for Cancellation (optional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Customer requested rescheduling, part unavailable..."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors"
              >
                No, Keep Booking
              </button>
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handleUpdateStatus("Cancelled", cancelReason || "Cancelled by workshop staff")}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold transition-colors"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
