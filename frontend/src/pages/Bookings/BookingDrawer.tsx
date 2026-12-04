import React, { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  X,
  Phone,
  Copy,
  Check,
  Calendar,
  Clock,
  User,
  Car,
  Wrench,
  Receipt,
  History,
  ArrowRight,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
  ChevronRight,
} from "lucide-react"
import { type Booking, money } from "../../data"
import { Badge, Button } from "../../components/ui"

interface BookingDrawerProps {
  booking: Booking | null
  onClose: () => void
  onUpdateStatus: (bookingId: string, nextStatus: string) => Promise<void> | void
}

export function BookingDrawer({
  booking,
  onClose,
  onUpdateStatus,
}: BookingDrawerProps) {
  const navigate = useNavigate()
  const [copiedPhone, setCopiedPhone] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)

  // Listen for Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  // Prevent background scroll when drawer is open
  useEffect(() => {
    if (booking) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
    }
  }, [booking])

  if (!booking) return null

  const handleCopyPhone = () => {
    if (booking.phone) {
      navigator.clipboard.writeText(booking.phone)
      setCopiedPhone(true)
      setTimeout(() => setCopiedPhone(false), 2000)
    }
  }

  const handleStatusTransition = async (nextStatus: string) => {
    setIsUpdating(true)
    try {
      await onUpdateStatus(booking.id, nextStatus)
      setConfirmCancel(false)
    } finally {
      setIsUpdating(false)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Pending":
        return {
          bg: "bg-amber-500",
          lightBg: "bg-amber-50",
          text: "text-amber-700",
          border: "border-amber-200",
        }
      case "Confirmed":
        return {
          bg: "bg-blue-500",
          lightBg: "bg-blue-50",
          text: "text-blue-700",
          border: "border-blue-200",
        }
      case "Checked In":
        return {
          bg: "bg-purple-500",
          lightBg: "bg-purple-50",
          text: "text-purple-700",
          border: "border-purple-200",
        }
      case "In Progress":
        return {
          bg: "bg-sky-500",
          lightBg: "bg-sky-50",
          text: "text-sky-700",
          border: "border-sky-200",
        }
      case "Completed":
        return {
          bg: "bg-emerald-500",
          lightBg: "bg-emerald-50",
          text: "text-emerald-700",
          border: "border-emerald-200",
        }
      case "Cancelled":
        return {
          bg: "bg-rose-500",
          lightBg: "bg-rose-50",
          text: "text-rose-700",
          border: "border-rose-200",
        }
      default:
        return {
          bg: "bg-slate-500",
          lightBg: "bg-slate-50",
          text: "text-slate-700",
          border: "border-slate-200",
        }
    }
  }

  const statusStyle = getStatusColor(booking.status)

  // Format created date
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

  // Derive initial or fallback timeline events
  const timelineEvents = booking.timeline && booking.timeline.length > 0
    ? booking.timeline
    : [
        {
          toStatus: "Pending",
          notes: "Booking created",
          changedAt: booking.createdAt || new Date().toISOString(),
          changedBy: "AutoCare Portal",
        },
        ...(booking.status !== "Pending"
          ? [
              {
                toStatus: booking.status,
                notes: `Status updated to ${booking.status}`,
                changedAt: booking.updatedAt || new Date().toISOString(),
                changedBy: "Staff",
              },
            ]
          : []),
      ]

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      {/* Subtle backdrop over remaining screen */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Left-side slide-out drawer container */}
      <div className="fixed inset-y-0 left-0 flex max-w-full z-50">
        <aside
          className="
            w-screen sm:w-[44vw] sm:min-w-[390px] sm:max-w-[580px]
            bg-white shadow-2xl flex flex-col h-full border-r border-slate-200
            transform transition-transform duration-250 ease-out translate-x-0
          "
        >
          {/* Top Status Accent Bar */}
          <div className={`h-1.5 w-full ${statusStyle.bg}`} />

          {/* Section A: Header */}
          <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between bg-slate-50/60 shrink-0">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-base font-bold text-slate-800 font-heading tracking-tight">
                  {booking.id}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusStyle.lightBg} ${statusStyle.text} ${statusStyle.border}`}
                >
                  {booking.status}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span>Created {formatCreatedAt(booking.createdAt)}</span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                  Source: {booking.source || "Manual"}
                </span>
              </div>
            </div>

            <button
              onClick={onClose}
              type="button"
              className="p-1.5 -mr-1.5 text-slate-450 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
              aria-label="Close drawer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Independent Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-sm">
            {/* Section B: Customer Information */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center gap-2 mb-3 text-slate-500">
                <User size={15} className="text-slate-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Customer Details
                </h4>
              </div>

              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-850">
                    {booking.customer}
                  </h3>
                  <p className="text-xs text-slate-600 font-mono mt-0.5">
                    {booking.phone}
                  </p>
                  {booking.email && (
                    <p className="text-xs text-slate-500 mt-0.5">{booking.email}</p>
                  )}
                  {booking.customerId && (
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">
                      CID: {booking.customerId.slice(0, 8)}...
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`tel:${booking.phone}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                    title="Call customer"
                  >
                    <Phone size={12} />
                    Call
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    title="Copy phone"
                  >
                    {copiedPhone ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    {copiedPhone ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            </div>

            {/* Section C: Vehicle Information */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center gap-2 mb-2.5 text-slate-500">
                <Car size={15} className="text-slate-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Vehicle Information
                </h4>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-450 block text-[11px]">Make & Model</span>
                  <strong className="text-slate-800 text-xs font-semibold block">
                    {booking.vehicle}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-450 block text-[11px]">Registration Plate</span>
                  <span className="inline-block mt-0.5 px-2 py-0.5 bg-slate-100 text-slate-800 font-mono font-bold rounded border border-slate-200 text-xs">
                    {booking.plate}
                  </span>
                </div>
                {booking.year && (
                  <div>
                    <span className="text-slate-450 block text-[11px]">Year</span>
                    <span className="text-slate-700 font-medium">{booking.year}</span>
                  </div>
                )}
                <div>
                  <span className="text-slate-450 block text-[11px]">Workshop Bay</span>
                  <span className="text-slate-700 font-medium">Bay 2 · Mechanical</span>
                </div>
              </div>
            </div>

            {/* Section D: Appointment Details */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center gap-2 mb-2.5 text-slate-500">
                <Clock size={15} className="text-slate-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Appointment Details
                </h4>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-450 block text-[11px]">Date</span>
                  <strong className="text-slate-800 font-semibold">
                    {booking.date || "Today"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-450 block text-[11px]">Scheduled Time</span>
                  <strong className="text-slate-800 font-semibold">
                    {booking.time} ({booking.durationMinutes || 45} mins)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-450 block text-[11px]">Assigned Technician</span>
                  <strong className="text-slate-800 font-semibold">
                    {booking.technician || "Unassigned"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-450 block text-[11px]">Department</span>
                  <span className="text-slate-700 font-medium">AutoCare Workshop</span>
                </div>
              </div>
            </div>

            {/* Section E: Service & Complaint */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center gap-2 mb-2.5 text-slate-500">
                <Wrench size={15} className="text-slate-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Service Requirements
                </h4>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <span className="text-slate-450 block text-[11px]">Requested Service</span>
                  <strong className="text-slate-800 font-semibold text-sm">
                    {booking.service}
                  </strong>
                  {booking.serviceDescription && (
                    <p className="text-slate-500 text-xs mt-0.5">
                      {booking.serviceDescription}
                    </p>
                  )}
                </div>

                {booking.customerComplaint && (
                  <div className="mt-2 p-2 bg-amber-50/60 rounded border border-amber-200/60">
                    <span className="text-amber-800 font-semibold block text-[11px]">
                      Customer Complaint:
                    </span>
                    <p className="text-amber-900 text-xs mt-0.5">
                      {booking.customerComplaint}
                    </p>
                  </div>
                )}

                {booking.internalNotes && (
                  <div className="mt-2 p-2 bg-slate-50 rounded border border-slate-200/60">
                    <span className="text-slate-600 font-semibold block text-[11px]">
                      Internal Notes:
                    </span>
                    <p className="text-slate-700 text-xs mt-0.5">
                      {booking.internalNotes}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Section F: Financial Information */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2 text-slate-500">
                  <Receipt size={15} className="text-slate-400" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Financial Summary
                  </h4>
                </div>
                {booking.paymentStatus && (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      booking.paymentStatus === "Paid"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : booking.paymentStatus === "Partially Paid"
                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                        : "bg-slate-100 text-slate-700 border border-slate-200"
                    }`}
                  >
                    {booking.paymentStatus}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-450 block text-[11px]">Estimated Price</span>
                  <strong className="text-slate-800 text-xs font-semibold">
                    {booking.servicePrice ? money(booking.servicePrice) : "PKR 5,000"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-450 block text-[11px]">Invoiced Total</span>
                  <strong className="text-slate-800 text-xs font-semibold">
                    {booking.invoiceAmount ? money(booking.invoiceAmount) : "Pending job completion"}
                  </strong>
                </div>
                {booking.invoiceReference && (
                  <div>
                    <span className="text-slate-450 block text-[11px]">Invoice Ref</span>
                    <span className="font-mono text-slate-700">{booking.invoiceReference}</span>
                  </div>
                )}
                {booking.workOrderReference && (
                  <div>
                    <span className="text-slate-450 block text-[11px]">Linked Work Order</span>
                    <span className="font-mono text-slate-700">{booking.workOrderReference}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Section G: Activity Timeline */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-xs">
              <div className="flex items-center gap-2 mb-3 text-slate-500">
                <History size={15} className="text-slate-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Booking Activity Timeline
                </h4>
              </div>

              <div className="relative pl-4 space-y-3.5 border-l-2 border-slate-150">
                {timelineEvents.map((evt, idx) => (
                  <div key={evt.id || idx} className="relative">
                    <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-slate-400 ring-4 ring-white" />
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-semibold text-slate-800">
                        {evt.toStatus}
                      </strong>
                      <span className="text-[10px] text-slate-400">
                        {formatCreatedAt(evt.changedAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {evt.notes || `Booking marked as ${evt.toStatus}`}
                    </p>
                    {evt.changedBy && (
                      <span className="text-[10px] text-slate-400">By {evt.changedBy}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Status Transition Quick Actions */}
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Workflow Actions
              </div>

              {confirmCancel ? (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
                  <div className="flex items-center gap-2 text-rose-800 text-xs font-semibold mb-2">
                    <AlertCircle size={14} />
                    Confirm booking cancellation?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusTransition("Cancelled")}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-medium cursor-pointer"
                    >
                      Yes, Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded text-xs cursor-pointer"
                    >
                      Keep Booking
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {booking.status === "Pending" && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusTransition("Confirmed")}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors"
                    >
                      Confirm Booking
                    </button>
                  )}

                  {booking.status === "Confirmed" && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusTransition("Checked In")}
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors"
                    >
                      Check In Vehicle
                    </button>
                  )}

                  {booking.status === "Checked In" && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusTransition("In Progress")}
                      className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors"
                    >
                      Start Work
                    </button>
                  )}

                  {booking.status === "In Progress" && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleStatusTransition("Completed")}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors"
                    >
                      Mark Completed
                    </button>
                  )}

                  {!["Cancelled", "Completed"].includes(booking.status) && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => setConfirmCancel(true)}
                      className="px-3 py-1.5 border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-medium rounded-lg cursor-pointer transition-colors ml-auto"
                    >
                      Cancel Booking
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Prominent "View Full Details" Button at bottom */}
          <div className="p-4 border-t border-slate-200 bg-white shrink-0 shadow-[0_-4px_10px_rgba(0,0,0,0.03)]">
            <button
              type="button"
              onClick={() => {
                onClose()
                navigate(`/bookings/${booking.id}`)
              }}
              className="
                w-full py-2.5 px-4 bg-[#ee703d] hover:bg-[#e06330] text-white font-semibold
                rounded-xl shadow-sm flex items-center justify-center gap-2 text-sm
                transition-all duration-150 cursor-pointer active:scale-[0.99]
              "
            >
              <span>View Full Details</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}
