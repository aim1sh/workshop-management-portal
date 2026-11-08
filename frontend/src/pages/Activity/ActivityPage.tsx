import { Link } from "react-router-dom"
import { Bell, CheckCheck, ChevronRight } from "lucide-react"
import { Button } from "../../components/ui"

export function ActivityPage({
  read,
  setRead,
}: {
  read: boolean
  setRead: (v: boolean) => void
}) {
  return (
    <div className="activity-page">
      <div className="activity-title">
        <h2>Activity center</h2>
        <Button variant="ghost" onClick={() => setRead(true)}>
          <CheckCheck size={16} />
          {read ? "All caught up" : "Mark all as read"}
        </Button>
      </div>
      {[
        [
          "New booking received",
          "Fatima Asif requested AC diagnostics.",
          "/bookings",
        ],
        [
          "Estimate awaiting approval",
          "Bilal Ahmed · EST-1083 · PKR 18,500",
          "/estimates",
        ],
        [
          "Low-stock alert",
          "Toyota oil filters are below reorder level.",
          "/inventory",
        ],
        [
          "Vehicle ready for pickup",
          "Omar Farooq · Hyundai Tucson · WO-2040",
          "/work-orders/WO-2040",
        ],
      ].map((a, i) => (
        <Link
          key={a[0]}
          to={a[2]}
          className={`notification-row ${read ? "read" : ""}`}
        >
          <span className={`attention-icon ${i % 2 ? "amber" : "orange"}`}>
            <Bell size={17} />
          </span>
          <div>
            <strong>{a[0]}</strong>
            <p>{a[1]}</p>
            <small>24 October 2024 · demo event</small>
          </div>
          <ChevronRight size={16} />
        </Link>
      ))}
    </div>
  )
}
