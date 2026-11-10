import { useState } from "react"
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
import { Avatar, Badge, Button, PageHeading, CardHead } from "../../components/ui"
import { financeSummary } from "../../domain"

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
  invoices = directories.invoices.rows,
}: {
  range?: string
  invoices?: Row[]
}) {
  const [view, setView] = useState("Collected")
  const [period, setPeriod] = useState("This week")
  const finance = financeSummary(invoices, period === "Today")
  const chartTotal = view === "Collected" ? finance.collected : finance.invoiced
  const chartStep = chartTotal > 10000 ? 25000 : 10000
  const chartMax = Math.max(
    chartStep,
    Math.ceil(chartTotal / chartStep) * chartStep,
  )
  const values = [0, 0, 0, (chartTotal / chartMax) * 100, 0, 0, 0]

  return (
    <div className="card revenue-card">
      <CardHead title="Revenue & payments">
        <select
          aria-label="Revenue period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option>This week</option>
          <option>Today</option>
        </select>
      </CardHead>
      <div className="revenue-overview">
        <div>
          <small>
            {view === "Collected"
              ? "Collected payments"
              : "Issued invoice value"}{" "}
            <span className="demo-inline">· Demo</span>
          </small>
          <h3>
            <span>PKR</span>
            {(view === "Collected"
              ? finance.collected
              : finance.invoiced
            ).toLocaleString("en-PK")}
          </h3>
        </div>
        <div className="chart-legend">
          <span>
            <i /> {view}
          </span>
          <small>
            {range === "This month" ? "October sample week" : "21–27 October"}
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
              <div className="bar-column" key={i}>
                <div className="bar-pair" style={{ height: `${v}%` }}>
                  <span className={`bar-solid ${i === 3 ? "current" : ""}`} />
                </div>
                <small>
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
                </small>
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
}: {
  bookings: Booking[]
  jobs: Job[]
  invoices: Row[]
  open: (name: string) => void
}) {
  const [range, setRange] = useState("Today")
  const finance = financeSummary(invoices)
  const todayBookings = bookings.filter(
    (b) => !b.date || b.date === "2024-10-24",
  )
  const metrics = [
    {
      label: "Today's bookings",
      value: todayBookings.length,
      icon: "bookings",
      sub: `${todayBookings.filter((b) => b.status === "Pending").length} awaiting confirmation`,
      tone: "orange",
      to: "/bookings",
    },
    {
      label: "Vehicles in workshop",
      value: jobs.filter((j) => j.status !== "Delivered").length,
      icon: "cars",
      sub: "Across all service bays",
      tone: "blue",
      to: "/workboard",
    },
    {
      label: "Active work orders",
      value: jobs.filter(
        (j) => !["Delivered", "Ready for Pickup"].includes(j.status),
      ).length,
      icon: "jobs",
      sub: "Keep the day moving",
      tone: "purple",
      to: "/work-orders",
    },
    {
      label: "Awaiting approval",
      value: jobs.filter((j) => j.status === "Awaiting Approval").length,
      icon: "approvals",
      sub: "Customer response needed",
      tone: "amber",
      to: "/estimates?status=Awaiting+Approval",
    },
    {
      label: "Ready for pickup",
      value: jobs.filter((j) => j.status === "Ready for Pickup").length,
      icon: "pickup",
      sub: "Ready for a happy handover",
      tone: "green",
      to: "/work-orders?status=Ready+for+Pickup",
    },
    {
      label: "Outstanding balance",
      value: finance.outstanding.toLocaleString("en-PK"),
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
          Thursday, 24 October 2024 <span className="demo-tag">DEMO DATA</span>
        </span>
      </div>
      <PageHeading
        title="Good morning, Hassan"
        description="Here's what's happening at AutoCare Workshop today."
      >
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
            {range === "Today"
              ? "Your daily operations, in one place"
              : `${range} · operational snapshot; reporting below`}
          </span>
          <Button variant="ghost" onClick={() => open("customer")}>
            <Plus size={15} />
            Add Customer
          </Button>
          <Button>
            <CalendarDays size={15} />
            {range === "Today"
              ? "24 Oct, 2024"
              : range === "This week"
                ? "21–27 Oct, 2024"
                : "October 2024"}
          </Button>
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
          <CardHead title="Today's appointments" count={todayBookings.length}>
            <Link className="text-link" to="/bookings">
              View calendar
              <ArrowRight size={14} />
            </Link>
          </CardHead>
          <div className="card-subhead">
            <span>
              <span className="live-dot" /> Your next arrival is at{" "}
              <strong>10:00 AM</strong>
            </span>
            <Link to="/bookings?status=Pending" className="subtle-link">
              {todayBookings.filter((b) => b.status === "Pending").length} new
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
                {todayBookings.slice(0, 5).map((b, i) => (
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
              </tbody>
            </table>
          </div>
          <Link to="/bookings" className="card-bottom-link">
            View all {todayBookings.length} appointments
            <ArrowRight size={14} />
          </Link>
        </div>
        <div className="card attention-card">
          <CardHead title="Needs your attention">
            <span className="attention-count">3</span>
          </CardHead>
          <p className="card-intro">A few things to keep the day on track.</p>
          <Link
            className="attention-item"
            to="/estimates?status=Awaiting+Approval"
          >
            <span className="attention-icon amber">
              <FileCheck2 size={18} />
            </span>
            <div>
              <strong>Estimate awaiting approval</strong>
              <p>Suzuki Swift · LED-5621</p>
              <small>EST-1083 · {money(18500)}</small>
            </div>
            <ChevronRight size={16} />
          </Link>
          <Link className="attention-item" to="/work-orders/WO-2039">
            <span className="attention-icon red">
              <Clock3 size={18} />
            </span>
            <div>
              <strong>Job waiting for parts</strong>
              <p>Kia Sportage · LEF-7084</p>
              <small>AC compressor · follow up with supplier</small>
            </div>
            <ChevronRight size={16} />
          </Link>
          <Link className="attention-item" to="/inventory?status=Low+Stock">
            <span className="attention-icon amber">
              <Package size={18} />
            </span>
            <div>
              <strong>2 parts running low</strong>
              <p>Oil filters & engine oil</p>
              <small>Below their reorder levels</small>
            </div>
            <ChevronRight size={16} />
          </Link>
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
            {["Ali Raza", "Usman Shah", "Hassan Ali"].map((name, i) => (
              <Link to="/schedule" className="workload-person" key={name}>
                <Avatar name={name} color={i} />
                <div>
                  <div>
                    <strong>{name}</strong>
                    <span>
                      {jobs.filter((j) => j.technician === name).length} active
                      jobs
                    </span>
                  </div>
                  <div className="workload-track">
                    <span className={`workload-fill fill-${i}`} />
                  </div>
                  <small>
                    {
                      [
                        "Engine & AC specialist",
                        "Brakes & suspension",
                        "Electrical & wheel services",
                      ][i]
                    }
                  </small>
                </div>
                <Badge>{i === 1 ? "Busy" : "Available"}</Badge>
              </Link>
            ))}
          </div>
          <div className="workload-note">
            <span className="live-dot" />3 technicians on duty
            <span>6 assigned jobs</span>
          </div>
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
            {[
              [
                "green",
                "Vehicle ready for pickup",
                "WO-2040 · Hyundai Tucson · Usman Shah",
                "12 min ago",
              ],
              [
                "orange",
                "New PitPerks booking received",
                "BK-1051 · Fatima Asif · AC diagnostics",
                "24 min ago",
              ],
              [
                "blue",
                "Work started on Honda Civic",
                "WO-2042 · Brake service · Usman Shah",
                "38 min ago",
              ],
            ].map((a) => (
              <div className="activity-row" key={a[1]}>
                <span className={`activity-dot ${a[0]}`} />
                <div>
                  <strong>{a[1]}</strong>
                  <p>{a[2]}</p>
                </div>
                <small>{a[3]}</small>
              </div>
            ))}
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
              <strong>4</strong>
              <small>Today's app bookings</small>
            </div>
            <div>
              <strong>1</strong>
              <small>Offer redemptions · Oct</small>
            </div>
            <Link to="/offers">
              Manage your perks
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
