import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react"
import { X, Search } from "lucide-react"

export { AppSelect, type SelectOption, customSelectStyles } from "./Select"
export function Button({
  children,
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost"
  children: ReactNode
}) {
  return (
    <button className={`btn btn-${variant} ${className}`} {...props}>
      {children}
    </button>
  )
}
export function Badge({ children }: { children: ReactNode }) {
  const text = String(children)
  const tone = /Progress|Checked|Inspection|Sent|Submitted/.test(text)
    ? "blue"
    : /Pending|Approval|Low Stock|Waiting|Draft|Scheduled|Unpaid/.test(text)
      ? "amber"
      : /Overdue|Cancelled|Declined|High/.test(text)
        ? "red"
        : /Confirmed|Active|Paid|Pickup|Stock|Approved|Delivered|Recorded/.test(
              text,
            )
          ? "green"
          : "gray"
  return (
    <span className={`badge ${tone}`}>
      <span />
      {children}
    </span>
  )
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        const rect = e.currentTarget.getBoundingClientRect()
        const isDialogContent =
          rect.top <= e.clientY &&
          e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX &&
          e.clientX <= rect.left + rect.width
        if (!isDialogContent) onClose()
      }}
      className="modal"
      aria-label={title}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <Button variant="ghost" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </Button>
      </div>
      {children}
    </dialog>
  )
}
interface AvatarProps {
  name: string
  color?: number
}
export function Avatar({ name, color = 0 }: AvatarProps) {
  return (
    <span className={`avatar avatar-${color % 4}`}>
      {name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")}
    </span>
  )
}

export function PageHeading({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  )
}

export function CardHead({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children?: ReactNode
}) {
  return (
    <div className="card-head">
      <h2>
        {title}
        {count !== undefined && <span className="count-badge">{count}</span>}
      </h2>
      {children}
    </div>
  )
}

export function FilterBar({
  search,
  setSearch,
  status,
  setStatus,
  statuses,
  placeholder = "Search by name, registration or reference...",
  children,
}: {
  search: string
  setSearch: (s: string) => void
  status: string
  setStatus: (s: string) => void
  statuses: string[]
  placeholder?: string
  children?: ReactNode
}) {
  return (
    <div className="filter-bar">
      <div className="table-search">
        <Search size={17} />
        <input
          aria-label="Search records"
          placeholder={placeholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <select
        aria-label="Filter by status"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {children}
    </div>
  )
}
