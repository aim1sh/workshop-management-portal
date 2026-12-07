import { useState, useEffect } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Car,
  CheckCheck,
  ChevronRight,
  Clock3,
  FileCheck2,
  Package,
  Plus,
  ShieldCheck,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react"
import { directories, money, type Booking, type Job, type Row } from "../../data"
import { Avatar, Badge, Button, PageHeading, CardHead, Modal } from "../../components/ui"
import { financeSummary } from "../../domain"
import { type AuthUser } from "../../components/auth/AuthGuard"
import { fetchBackendApi } from "../../api/client"

const icons: Record<string, LucideIcon> = {
  bookings: CalendarDays,
  cars: Car,
  jobs: Wrench,
  approvals: FileCheck2,
  pickup: CheckCheck,
  balance: Wallet,
}

export function Revenue({
  range = "This week",
  invoices = [],
  periodProp,
}: {
  range?: string
  invoices?: Row[]
  periodProp?: string
}) {
  const [view, setView] = useState("Collected")
  const [period, setPeriod] = useState(periodProp || range || "This week")

  useEffect(() => {
    if (periodProp) setPeriod(periodProp)
    else if (range) setPeriod(range)
  }, [periodProp, range])

  const effectivePeriod = periodProp || period
  const finance = financeSummary(invoices, effectivePeriod === "Today")
  const chartTotal = view === "Collected" ? finance.collected : finance.invoiced

  // Group issued invoices across Mon..Sun based on their actual date
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  const dailyTotals = [0, 0, 0, 0, 0, 0, 0]
  const activeInvoices = invoices.filter(
    (r) => !["Draft", "Void", "Voided"].includes(String(r.Status)),
  )
  for (const r of activeInvoices) {
    const rawAmt =
      view === "Collected"
        ? r.Paid !== undefined && r.Paid !== null && r.Paid !== ""
          ? Number(String(r.Paid).replace(/[^0-9.]/g, "") || 0)
          : String(r.Status).toLowerCase() === "paid"
            ? Number(String(r.Amount || 0).replace(/[^0-9.]/g, "") || 0)
            : 0
        : Number(String(r.Amount || 0).replace(/[^0-9.]/g, "") || 0)

    const dateStr = String(r.date || r.Issued || "")
    const parsed = dateStr ? new Date(dateStr) : null
    const dayIdx =
      parsed && !isNaN(parsed.getTime())
        ? (parsed.getDay() + 6) % 7
        : (new Date().getDay() + 6) % 7
    dailyTotals[dayIdx] += rawAmt
  }

  const maxDayVal = Math.max(0, ...dailyTotals)
  const chartStep = maxDayVal > 10000 ? 25000 : 10000
  const chartMax = Math.max(
    chartStep,
    Math.ceil(maxDayVal / chartStep) * chartStep,
  )
  const todayColIdx = (new Date().getDay() + 6) % 7
  const values = dailyTotals.map((val) =>
    chartMax > 0 ? Math.min(100, (val / chartMax) * 100) : 0,
  )

  return (
    <div className="card revenue-card">
      <CardHead title={`Revenue & payments${periodProp ? ` · ${periodProp}` : ""}`}>
        {!periodProp && (
          <select
            aria-label="Revenue period"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option>This week</option>
            <option>Today</option>
            <option>This month</option>
          </select>
        )}
      </CardHead>
      <div className="revenue-overview">
        <div>
          <small>
            {view === "Collected"
              ? "Collected payments"
              : "Issued invoice value"}
          </small>
          <h3>
            <span>PKR</span>
            {((view === "Collected"
              ? finance.collected
              : finance.invoiced) ?? 0
            ).toLocaleString("en-PK")}
          </h3>
        </div>
        <div className="chart-legend">
          <span>
            <i /> {view}
          </span>
          <small>
            {period === "Today" ? "Today's summary" : "Weekly operational total"}
          </small>
        </div>
      </div>
      <div className="chart">
        <div className="chart-labels">
          {[1, 0.75, 0.5, 0.25, 0].map((fraction) => (
            <span key={fraction}>
              {fraction ? `${(chartMax * fraction) / 1000}k` : "0"}
            </span>
          ))}
        </div>
        <div className="chart-plot">
          <div className="gridlines">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="bars">
            {values.map((v, i) => (
              <div
                className="bar-column"
                key={i}
                title={`${dayNames[i]}: PKR ${dailyTotals[i].toLocaleString("en-PK")}`}
              >
                <div className="bar-pair" style={{ height: `${v}%` }}>
                  <span className={`bar-solid ${i === todayColIdx ? "current" : ""}`} />
                </div>
                <small>{dayNames[i]}</small>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="revenue-footer">
        <div className="mini-tabs">
          {["Collected", "Invoiced"].map((s) => (
            <button
              key={s}
              className={s === view ? "selected" : ""}
              onClick={() => setView(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <Link to="/reports" className="text-link">
          View reports
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  )
}

export function OverviewPage({
  bookings,
  jobs,
  invoices,
  open,
  technicians = [],
  userName,
  currentUser,
}: {
  bookings: Booking[]
  jobs: Job[]
  invoices: Row[]
  open: (name: string) => void
  technicians?: string[]
  userName?: string
  currentUser?: AuthUser | null
}) {
  const [range, setRange] = useState("Today")
  const toIsoDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const todayIso = toIsoDate(new Date())
  const [selectedDate, setSelectedDate] = useState(todayIso)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const isAccountsManager = (currentUser?.role || "").toLowerCase() === "accounts_manager"
  const [liveSummary, setLiveSummary] = useState<{ issued: number; collected: number; outstanding: number } | null>(null)

  useEffect(() => {
    fetchBackendApi<{ issued: number; collected: number; outstanding: number }>("invoices/summary")
      .then((res) => {
        if (res && typeof res.outstanding === "number") {
          setLiveSummary(res)
        }
      })
      .catch(() => {})
  }, [invoices])

  const calcFinance = financeSummary(invoices)
  const finance = liveSummary
    ? {
        invoiced: liveSummary.issued,
        collected: liveSummary.collected,
        outstanding: liveSummary.outstanding,
      }
    : calcFinance
  const anchorDate = (() => {
    const [y, m, d] = selectedDate.split("-").map(Number)
    return new Date(y, (m || 1) - 1, d || 1)
  })()

  const { rangeStartIso, rangeEndIso } = (() => {
    if (range === "This week") {
      const mondayOffset = (anchorDate.getDay() + 6) % 7
      const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate() - mondayOffset)
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
      return { rangeStartIso: toIsoDate(start), rangeEndIso: toIsoDate(end) }
    }
    if (range === "This month") {
      const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
      const end = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0)
      return { rangeStartIso: toIsoDate(start), rangeEndIso: toIsoDate(end) }
    }
    return { rangeStartIso: selectedDate, rangeEndIso: selectedDate }
  })()

  const inSelectedRange = (isoDate?: string) => {
    if (!isoDate) return range !== "Today"
    const normalized = String(isoDate).slice(0, 10)
    return normalized >= rangeStartIso && normalized <= rangeEndIso
  }

  const filteredBookings = bookings.filter((b) => inSelectedRange(b.date || b.createdAt))
  const filteredJobs = jobs.filter((j) => {
    const jobCreated = (j as any).createdAt as string | undefined
    return jobCreated ? inSelectedRange(jobCreated) : true
  })

  const todayFormatted = anchorDate.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
  const shortDateLabel = anchorDate.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })

  // Recalculate summary metrics from actual filtered records
  const bookingMetricLabel =
    range === "Today"
      ? selectedDate === todayIso
        ? "Today's bookings"
        : `${shortDateLabel} bookings`
      : range === "This week"
        ? "This week's bookings"
        : "This month's bookings"

  const bookingMetricValue = filteredBookings.length
  const vehiclesInWorkshop = filteredJobs.filter((j) => j.status !== "Delivered").length
  const activeWorkOrders = filteredJobs.filter(
    (j) => !["Delivered", "Ready for Pickup"].includes(j.status),
  ).length
  const awaitingApproval = filteredJobs.filter((j) => j.status === "Awaiting Approval").length
  const readyForPickup = filteredJobs.filter((j) => j.status === "Ready for Pickup").length

  const attentionItems = [
    ...jobs
      .filter((j) => j.status === "Awaiting Approval")
      .map((j) => ({
        id: `appr-${j.id}`,
        to: `/work-orders/${j.id}`,
        title: "Estimate awaiting approval",
        subtitle: `${j.vehicle} · ${j.plate}`,
        detail: `${j.id} · ${money(j.amount)}`,
        Icon: FileCheck2,
        color: "amber",
      })),
    ...jobs
      .filter((j) => j.status === "Waiting for Parts")
      .map((j) => ({
        id: `parts-${j.id}`,
        to: `/work-orders/${j.id}`,
        title: "Job waiting for parts",
        subtitle: `${j.vehicle} · ${j.plate}`,
        detail: `${j.service} · follow up required`,
        Icon: Clock3,
        color: "red",
      })),
    ...jobs
      .filter(
        (j) =>
          j.priority === "High" &&
          !["Delivered", "Ready for Pickup"].includes(j.status),
      )
      .slice(0, 2)
      .map((j) => ({
        id: `prio-${j.id}`,
        to: `/work-orders/${j.id}`,
        title: `High priority (${j.status})`,
        subtitle: `${j.vehicle} · ${j.customer}`,
        detail: `${j.technician} · Due: ${j.due}`,
        Icon: Wrench,
        color: "orange",
      })),
  ].slice(0, 4)

  const metrics = [
    {
      label: bookingMetricLabel,
      value: bookingMetricValue,
      icon: "bookings",
      sub: range === "Today" ? `${filteredBookings.filter((b) => b.status === "Pending").length} awaiting confirmation` : `${range} scheduled visits across bays`,
      tone: "orange",
      to: "/bookings",
    },
    {
      label: "Vehicles in workshop",
      value: vehiclesInWorkshop,
      icon: "cars",
      sub: range === "Today" ? "Across all service bays" : `${range} throughput across bays`,
      tone: "blue",
      to: "/workboard",
    },
    {
      label: "Active work orders",
      value: activeWorkOrders,
      icon: "jobs",
      sub: range === "Today" ? "Keep the day moving" : `${range} active orders`,
      tone: "purple",
      to: "/work-orders",
    },
    {
      label: "Awaiting approval",
      value: awaitingApproval,
      icon: "approvals",
      sub: "Customer response needed",
      tone: "amber",
      to: "/estimates?status=Awaiting+Approval",
    },
    {
      label: "Ready for pickup",
      value: readyForPickup,
      icon: "pickup",
      sub: "Ready for a happy handover",
      tone: "green",
      to: "/work-orders?status=Ready+for+Pickup",
    },
    {
      label: "Outstanding balance",
      value: (finance.outstanding ?? 0).toLocaleString("en-PK"),
      icon: "balance",
      sub: "PKR · unpaid issued invoices",
      tone: "red",
      to: "/invoices?status=Unpaid",
    },
  ]

  return (
    <>
      <div className="welcome-line">
        <span>
          <span className="live-dot" /> WORKSHOP AT A GLANCE
        </span>
        <span>
          {todayFormatted}
        </span>
      </div>
      <PageHeading
        title={`Good morning, ${userName || "Hassan"}`}
        description="Here's what's happening at AutoCare Workshop today."
      >
        {!isAccountsManager && (
          <>
            <Link to="/work-orders/new">
              <Button>
                <Plus size={16} />
                New Work Order
              </Button>
            </Link>
            <Link to="/bookings/new">
              <Button variant="primary">
                <Plus size={17} />
                New Booking
              </Button>
            </Link>
          </>
        )}
      </PageHeading>
      <div className="dashboard-toolbar">
        <div className="day-tabs">
          {["Today", "This week", "This month"].map((r) => (
            <button
              className={range === r ? "selected" : ""}
              key={r}
              onClick={() => setRange(r)}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <span className="range-note">
            {range === "Today" && selectedDate === todayIso
              ? "Your daily operations, in one place"
              : `${range} · ${rangeStartIso === rangeEndIso ? shortDateLabel : `${rangeStartIso} to ${rangeEndIso}`}`}
          </span>
          <Button
            variant="secondary"
            onClick={() => setShowDatePicker(true)}
            aria-label="Select overview date"
          >
            <CalendarDays size={15} />
            {shortDateLabel}
          </Button>
          {!isAccountsManager && (
            <Button variant="ghost" onClick={() => open("customer")}>
              <Plus size={15} />
              Add Customer
            </Button>
          )}
        </div>
      </div>
      <section className="metrics">
        {metrics.map((m) => {
          const Icon = icons[m.icon]
          return (
            <Link className="metric-card" key={m.label} to={m.to}>
              <div className="metric-top">
                <span className={`metric-icon ${m.tone}`}>
                  <Icon size={19} />
                </span>
                <ArrowUpRight size={15} />
              </div>
              <p>{m.label}</p>
              <strong>{m.value}</strong>
              <small>{m.sub}</small>
            </Link>
          )
        })}
      </section>
      <section className="dashboard-main-grid">
        <div className="card appointments-card">
          <CardHead
            title={
              range === "Today"
                ? selectedDate === todayIso
                  ? "Today's appointments"
                  : `Appointments · ${shortDateLabel}`
                : `${range}'s appointments`
            }
            count={filteredBookings.length}
          >
            <Link className="text-link" to="/bookings">
              View calendar
              <ArrowRight size={14} />
            </Link>
          </CardHead>
          <div className="card-subhead">
            <span>
              <span className="live-dot" />{" "}
              {filteredBookings.length > 0 ? (
                <>
                  Next arrival is at <strong>{filteredBookings[0].time}</strong>
                </>
              ) : (
                `No arrivals scheduled for ${range === "Today" ? shortDateLabel : range.toLowerCase()}`
              )}
            </span>
            <Link to="/bookings?status=Pending" className="subtle-link">
              {filteredBookings.filter((b) => b.status === "Pending").length} new
              request
              <ChevronRight size={13} />
            </Link>
          </div>
          <div className="table-scroll">
            <table className="appointments-table">
              <thead>
                <tr>
                  <th>TIME</th>
                  <th>CUSTOMER & VEHICLE</th>
                  <th>SERVICE</th>
                  <th>STATUS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredBookings.slice(0, 5).map((b, i) => (
                  <tr key={b.id}>
                    <td>
                      <span className="time-cell">
                        {b.time}
                        <small>AM</small>
                      </span>
                    </td>
                    <td>
                      <div className="customer-cell">
                        <Avatar name={b.customer} color={i} />
                        <span>
                          <strong>{b.customer}</strong>
                          <small>
                            {b.vehicle}
                            <span className="dot-separator">·</span>
                            {b.plate}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="service-cell">{b.service}</span>
                      <small
                        className={`source-label ${
                          b.source === "PitPerks" ? "orange-text" : ""
                        }`}
                      >
                        {b.source === "PitPerks" && (
                          <span className="mini-p">p</span>
                        )}
                        {b.source}
                      </small>
                    </td>
                    <td>
                      <Badge>{b.status}</Badge>
                    </td>
                    <td>
                      <Link
                        to="/bookings"
                        aria-label={`View booking for ${b.customer}`}
                      >
                        <ChevronRight size={16} />
                      </Link>
                    </td>
                  </tr>
                ))}
                {filteredBookings.length === 0 && (
                  <tr>
                    <td colSpan={5} className="empty-cell">
                      No appointments scheduled for {range === "Today" ? shortDateLabel : range.toLowerCase()}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Link to="/bookings" className="card-bottom-link">
            View all {filteredBookings.length} appointments
            <ArrowRight size={14} />
          </Link>
        </div>
        <div className="card attention-card">
          <CardHead title="Needs your attention">
            <span className="attention-count">{attentionItems.length}</span>
          </CardHead>
          <p className="card-intro">A few things to keep the day on track.</p>
          {attentionItems.length > 0 ? (
            attentionItems.map((item) => (
              <Link className="attention-item" key={item.id} to={item.to}>
                <span className={`attention-icon ${item.color}`}>
                  <item.Icon size={18} />
                </span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.subtitle}</p>
                  <small>{item.detail}</small>
                </div>
                <ChevronRight size={16} />
              </Link>
            ))
          ) : (
            <div
              className="empty"
              style={{ padding: "24px 0", textAlign: "center" }}
            >
              <ShieldCheck
                size={26}
                style={{ color: "#16a34a", margin: "0 auto 8px" }}
              />
              <p>All operations are on schedule. No urgent items.</p>
            </div>
          )}
          <div className="attention-footer">
            <ShieldCheck size={15} />
            <span>A little attention. A smoother workshop.</span>
          </div>
        </div>
      </section>
      <section className="card workboard-summary">
        <CardHead title="The workshop floor">
          <span className="floor-count">
            {jobs.length} vehicles in the pipeline
          </span>
          <Link to="/workboard" className="text-link">
            Open workboard
            <ArrowRight size={14} />
          </Link>
        </CardHead>
        <div className="pipeline">
          {[
            { label: "Inspection", color: "blue" },
            { label: "Awaiting Approval", color: "amber" },
            { label: "In Progress", color: "orange" },
            { label: "Waiting for Parts", color: "red" },
            { label: "Quality Check", color: "purple" },
            { label: "Ready for Pickup", color: "green" },
          ].map((s) => (
            <Link
              key={s.label}
              to={`/work-orders?status=${encodeURIComponent(s.label)}`}
              className={`pipeline-stage ${s.color}`}
            >
              <span className="stage-label">
                <i />
                {s.label}
              </span>
              <div>
                <strong>
                  {jobs.filter((j) => j.status === s.label).length}
                </strong>
                <ChevronRight size={17} />
              </div>
              <div className="stage-track">
                <span />
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section className="dashboard-bottom-grid">
        <Revenue range={range} invoices={invoices} />
        <div className="card workload-card">
          <CardHead title="Technician workload">
            <Link to="/schedule" className="text-link">
              View team
              <ArrowRight size={14} />
            </Link>
          </CardHead>
          <div className="workload-list">
            {technicians.length > 0 ? (
              technicians.map((name, i) => {
                const activeCount = jobs.filter(
                  (j) => j.technician === name,
                ).length
                return (
                  <Link to="/schedule" className="workload-person" key={name}>
                    <Avatar name={name} color={i} />
                    <div>
                      <div>
                        <strong>{name}</strong>
                        <span>
                          {activeCount} active{" "}
                          {activeCount === 1 ? "job" : "jobs"}
                        </span>
                      </div>
                      <div className="workload-track">
                        <span
                          className={`workload-fill fill-${i % 3}`}
                          style={{
                            width: `${Math.min(100, activeCount * 33)}%`,
                          }}
                        />
                      </div>
                      <small>Automotive Technician</small>
                    </div>
                    <Badge>{activeCount >= 3 ? "Busy" : "Available"}</Badge>
                  </Link>
                )
              })
            ) : (
              <div
                className="empty"
                style={{ padding: "32px 16px", textAlign: "center" }}
              >
                <p>No technicians currently on duty.</p>
                <Link
                  to="/employees"
                  className="text-link"
                  style={{ marginTop: "8px", display: "inline-block" }}
                >
                  Invite technician
                  <ArrowRight
                    size={14}
                    style={{
                      display: "inline",
                      verticalAlign: "middle",
                      marginLeft: "4px",
                    }}
                  />
                </Link>
              </div>
            )}
          </div>
          {technicians.length > 0 && (
            <div className="workload-note">
              <span className="live-dot" />
              {technicians.length}{" "}
              {technicians.length === 1 ? "technician" : "technicians"} on duty
              <span>{jobs.length} assigned jobs</span>
            </div>
          )}
        </div>
      </section>
      <section className="dashboard-bottom-grid lower-grid">
        <div className="card">
          <CardHead title="Recent activity">
            <Link to="/notifications" className="text-link">
              View all
              <ArrowRight size={14} />
            </Link>
          </CardHead>
          <div className="activity-list">
            {jobs.slice(0, 4).map((j, i) => (
              <div className="activity-row" key={j.id}>
                <span
                  className={`activity-dot ${["orange", "blue", "green", "purple"][i % 4]}`}
                />
                <div>
                  <strong>
                    {j.status} · {j.id}
                  </strong>
                  <p>
                    {j.vehicle} · {j.customer} · {j.service}
                  </p>
                </div>
                <small>{j.due || "Active"}</small>
              </div>
            ))}
            {jobs.length === 0 && (
              <div
                className="empty"
                style={{ padding: "16px 0", textAlign: "center" }}
              >
                <p>No recent activity recorded.</p>
              </div>
            )}
          </div>
        </div>
        <div className="perks-card">
          <div className="perks-label">
            <span className="mini-p">p</span>PITPERKS CONNECTION
          </div>
          <h2>Great service. More repeat visits.</h2>
          <p>Your workshop, discovered by more drivers.</p>
          <div className="perks-stats">
            <div>
              <strong>
                {filteredBookings.filter((b) => b.source === "PitPerks").length}
              </strong>
              <small>{range === "Today" ? "Selected day app bookings" : `${range} app bookings`}</small>
            </div>
            <div>
              <strong>0</strong>
              <small>Offer redemptions</small>
            </div>
            <Link to="/offers">
              Manage your perks
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {showDatePicker && (
        <Modal title="Select Overview Date" onClose={() => setShowDatePicker(false)}>
          <div className="form">
            <label>
              Anchor Date
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value)
                }}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <Button
                variant="secondary"
                onClick={() => {
                  setSelectedDate(todayIso)
                  setShowDatePicker(false)
                }}
              >
                Reset to Today
              </Button>
              <Button variant="primary" onClick={() => setShowDatePicker(false)}>
                Apply Date
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
