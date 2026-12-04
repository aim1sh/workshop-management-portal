import React from "react"
import {
  CalendarDays,
  Clock,
  CalendarCheck2,
  UserCheck,
  Wrench,
  CheckCircle2,
  XCircle,
} from "lucide-react"
import { type Booking } from "../../data"

interface BookingStatusCardsProps {
  bookings: Booking[]
  selectedStatus: string
  onSelectStatus: (status: string) => void
}

interface StatusCardConfig {
  key: string
  label: string
  description: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  count: number
  colorClasses: {
    bg: string
    border: string
    iconBg: string
    iconColor: string
    activeRing: string
    activeBorder: string
    activeBg: string
  }
}

export function BookingStatusCards({
  bookings,
  selectedStatus,
  onSelectStatus,
}: BookingStatusCardsProps) {
  // Counts calculated dynamically from current dataset
  const totalCount = bookings.length
  const pendingCount = bookings.filter((b) => b.status === "Pending").length
  const confirmedCount = bookings.filter((b) => b.status === "Confirmed").length
  const checkedInCount = bookings.filter((b) => b.status === "Checked In").length
  const inProgressCount = bookings.filter((b) => b.status === "In Progress").length
  const completedCount = bookings.filter((b) => b.status === "Completed").length
  const cancelledCount = bookings.filter((b) => b.status === "Cancelled").length

  const cards: StatusCardConfig[] = [
    {
      key: "",
      label: "Total Bookings",
      description: "All scheduled",
      icon: CalendarDays,
      count: totalCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-slate-200",
        iconBg: "bg-slate-100",
        iconColor: "text-slate-650",
        activeRing: "ring-2 ring-slate-400",
        activeBorder: "border-slate-400",
        activeBg: "bg-slate-50/70",
      },
    },
    {
      key: "Pending",
      label: "Pending",
      description: "Awaiting confirmation",
      icon: Clock,
      count: pendingCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-amber-200/80",
        iconBg: "bg-amber-50",
        iconColor: "text-amber-600",
        activeRing: "ring-2 ring-amber-500",
        activeBorder: "border-amber-500",
        activeBg: "bg-amber-50/60",
      },
    },
    {
      key: "Confirmed",
      label: "Confirmed",
      description: "Slot reserved",
      icon: CalendarCheck2,
      count: confirmedCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-blue-200/80",
        iconBg: "bg-blue-50",
        iconColor: "text-blue-600",
        activeRing: "ring-2 ring-blue-500",
        activeBorder: "border-blue-500",
        activeBg: "bg-blue-50/60",
      },
    },
    {
      key: "Checked In",
      label: "Checked In",
      description: "Customer arrived",
      icon: UserCheck,
      count: checkedInCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-purple-200/80",
        iconBg: "bg-purple-50",
        iconColor: "text-purple-600",
        activeRing: "ring-2 ring-purple-500",
        activeBorder: "border-purple-500",
        activeBg: "bg-purple-50/60",
      },
    },
    {
      key: "In Progress",
      label: "In Progress",
      description: "Service underway",
      icon: Wrench,
      count: inProgressCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-sky-200/80",
        iconBg: "bg-sky-50",
        iconColor: "text-sky-600",
        activeRing: "ring-2 ring-sky-500",
        activeBorder: "border-sky-500",
        activeBg: "bg-sky-50/60",
      },
    },
    {
      key: "Completed",
      label: "Completed",
      description: "Service done",
      icon: CheckCircle2,
      count: completedCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-emerald-200/80",
        iconBg: "bg-emerald-50",
        iconColor: "text-emerald-600",
        activeRing: "ring-2 ring-emerald-500",
        activeBorder: "border-emerald-500",
        activeBg: "bg-emerald-50/60",
      },
    },
    {
      key: "Cancelled",
      label: "Cancelled",
      description: "Call off / void",
      icon: XCircle,
      count: cancelledCount,
      colorClasses: {
        bg: "bg-white",
        border: "border-rose-200/80",
        iconBg: "bg-rose-50",
        iconColor: "text-rose-600",
        activeRing: "ring-2 ring-rose-500",
        activeBorder: "border-rose-500",
        activeBg: "bg-rose-50/60",
      },
    },
  ]

  const handleCardClick = (cardKey: string) => {
    if (cardKey === "") {
      // "Total Bookings" card resets any status filter
      onSelectStatus("")
    } else if (selectedStatus === cardKey) {
      // Toggle off if already selected
      onSelectStatus("")
    } else {
      onSelectStatus(cardKey)
    }
  }

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-4"
      role="region"
      aria-label="Booking status summary cards"
    >
      {cards.map((card) => {
        const Icon = card.icon
        const isActive =
          card.key === ""
            ? !selectedStatus
            : selectedStatus.toLowerCase() === card.key.toLowerCase()

        return (
          <button
            key={card.label}
            type="button"
            onClick={() => handleCardClick(card.key)}
            className={`
              relative flex flex-col justify-between p-3 rounded-xl border text-left
              transition-all duration-150 ease-in-out cursor-pointer select-none
              shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:shadow-md hover:-translate-y-0.5
              ${isActive ? `${card.colorClasses.activeBg} ${card.colorClasses.activeBorder} ${card.colorClasses.activeRing}` : `${card.colorClasses.bg} ${card.colorClasses.border}`}
            `}
            aria-pressed={isActive}
            aria-label={`${card.label}: ${card.count} bookings. Click to ${isActive ? "clear filter" : "filter"}`}
          >
            <div className="flex items-center justify-between w-full mb-1.5">
              <span className="text-[11px] font-semibold text-slate-600 tracking-tight truncate">
                {card.label}
              </span>
              <div
                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${card.colorClasses.iconBg} ${card.colorClasses.iconColor}`}
              >
                <Icon size={13} />
              </div>
            </div>

            <div className="mt-0.5">
              <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-850 font-heading block leading-none">
                {card.count}
              </span>
              <span className="text-[10px] text-slate-400 font-medium block truncate mt-1">
                {card.description}
              </span>
            </div>

            {isActive && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-slate-800" />
            )}
          </button>
        )
      })}
    </div>
  )
}
