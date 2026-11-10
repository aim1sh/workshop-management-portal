import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Bell, CheckCheck, ChevronRight } from "lucide-react"
import { Button } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface ActivityItem {
  id: string
  action: string
  type: string
  user: string
  time: string
  details?: Record<string, unknown>
}

export function ActivityPage({
  read,
  setRead,
}: {
  read: boolean
  setRead: (v: boolean) => void
}) {
  const [items, setItems] = useState<ActivityItem[]>([])

  useEffect(() => {
    fetchBackendApi<{ items: ActivityItem[] }>("activity")
      .then((res) => {
        if (res.items) {
          setItems(res.items.slice(0, 15))
        }
      })
      .catch((err) => console.log("[API] Activity fetch:", err.message))
  }, [])

  const formatAction = (item: ActivityItem) => {
    if (item.action === "CREATE_BOOKING") {
      return {
        title: "New booking created",
        desc: `${String(item.details?.customer || "Customer")} · ${String(item.details?.plate || "")}`,
        link: "/bookings",
      }
    }
    if (item.action === "CREATE_WORK_ORDER") {
      return {
        title: "New work order created",
        desc: `${String(item.details?.customer || "Customer")} · ${String(item.details?.plate || "")}`,
        link: "/work-orders",
      }
    }
    if (item.action === "TRANSITION_WORK_ORDER") {
      return {
        title: `Work order: ${String(item.details?.to || "").replace(/_/g, " ")}`,
        desc: `Updated by ${item.user}`,
        link: "/workboard",
      }
    }
    return {
      title: item.action.replace(/_/g, " ").toLowerCase(),
      desc: `Logged by ${item.user}`,
      link: "/overview",
    }
  }

  const formatTime = (iso: string) => {
    try {
      const d = new Date(iso)
      return (
        d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) +
        " · " +
        d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })
      )
    } catch {
      return "Recent"
    }
  }

  return (
    <div className="activity-page">
      <div className="activity-title">
        <h2>Activity center</h2>
        <Button variant="ghost" onClick={() => setRead(true)}>
          <CheckCheck size={16} />
          {read ? "All caught up" : "Mark all as read"}
        </Button>
      </div>
      {items.length > 0 ? (
        items.map((item, i) => {
          const info = formatAction(item)
          return (
            <Link
              key={item.id}
              to={info.link}
              className={`notification-row ${read ? "read" : ""}`}
            >
              <span className={`attention-icon ${i % 2 ? "amber" : "orange"}`}>
                <Bell size={17} />
              </span>
              <div>
                <strong>{info.title}</strong>
                <p>{info.desc}</p>
                <small>{formatTime(item.time)}</small>
              </div>
              <ChevronRight size={16} />
            </Link>
          )
        })
      ) : (
        <div className="empty" style={{ padding: "32px 0", textAlign: "center" }}>
          <p>No recorded activity yet.</p>
        </div>
      )}
    </div>
  )
}
