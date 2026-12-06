import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Clock,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Badge, Button, CardHead, PageHeading } from "../../components/ui"

export interface PlatformOverviewData {
  totalDealerships: number
  activeDealerships: number
  suspendedDealerships: number
  pendingDealerships: number
  archivedDealerships: number
  activeSubscriptions: number
  pastDueSubscriptions: number
  trialSubscriptions: number
  expiredSubscriptions: number
  cancelledSubscriptions: number
  subscriptionDistribution: Array<{ status: string; label: string; count: number }>
  businessesByEdition: Array<{ id?: string; key: string; name: string; count: number }>
  growthSeries: Array<{ period: string; registrations: number }>
  recentTenants: Array<{
    id: string
    name: string
    code: string
    city: string
    status: string
    subscription_status: string
    edition_name: string
    created_at: string
  }>
  businessesRequiringAttention: Array<{
    id: string
    name: string
    code: string
    city: string
    status: string
    subscription_status: string
    suspension_reason?: string
    edition_name?: string
  }>
  totalWorkshops: number
  totalActiveUsers: number
  totalPlatformAdmins: number
  totalTenantUsers: number
  totalActiveWorkOrders: number
  recentPlatformEvents: Array<{
    id: string
    action: string
    entity_type: string
    entity_id?: string
    dealership_id?: string
    dealership_name?: string
    dealership_code?: string
    actor_name?: string
    created_at: string
  }>
}

export default function PlatformDashboardSection({ notify }: { notify: (msg: string) => void }) {
  const navigate = useNavigate()
  const [data, setData] = useState<PlatformOverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [edition, setEdition] = useState("all")

  async function loadOverview() {
    setLoading(true)
    setError("")
    try {
      const qs = new URLSearchParams()
      if (fromDate) qs.set("from", fromDate)
      if (toDate) qs.set("to", toDate)
      if (edition !== "all") qs.set("edition", edition)
      const queryStr = qs.toString() ? `?${qs.toString()}` : ""
      const res = await fetchBackendApi<PlatformOverviewData>(`platform/overview${queryStr}`)
      if (res) setData(res)
    } catch (err: any) {
      setError(err?.message || "Failed to load platform dashboard statistics")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOverview()
  }, [fromDate, toDate, edition])

  const maxGrowth = Math.max(1, ...(data?.growthSeries?.map((g) => g.registrations) || [1]))

  return (
    <>
      <div className="welcome-line">
        <span>
          <i className="live-dot" /> AUTOCARE PLATFORM SUPER ADMIN
        </span>
        <span>Live PostgreSQL Platform Telemetry</span>
      </div>

      <PageHeading
        title="Platform Dashboard"
        description="Real-time governance across registered businesses, product editions, subscriptions, and administrative activity."
      >
        <Button variant="secondary" onClick={() => { loadOverview(); notify("Dashboard metrics refreshed.") }}>
          <RefreshCw size={14} /> Refresh
        </Button>
        <Button variant="primary" onClick={() => navigate("/platform/businesses/onboard")}>
          + Onboard New Business
        </Button>
      </PageHeading>

      <div className="dashboard-toolbar">
        <div className="toolbar-right" style={{ flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--muted)" }}>
            From
            <input type="date" aria-label="Filter start date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "var(--muted)" }}>
            To
            <input type="date" aria-label="Filter end date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </label>
          <select aria-label="Filter by edition" value={edition} onChange={(e) => setEdition(e.target.value)}>
            <option value="all">All Editions</option>
            <option value="dealer">AutoCare Dealer</option>
            <option value="workshop">AutoCare Workshop</option>
            <option value="erp">AutoCare ERP</option>
            <option value="custom">Custom Edition</option>
          </select>
          {(fromDate || toDate || edition !== "all") && (
            <Button variant="ghost" onClick={() => { setFromDate(""); setToDate(""); setEdition("all") }}>
              Clear filters
            </Button>
          )}
        </div>
        <span className="range-note">
          {data ? `${data.totalWorkshops} workshop locations · ${data.totalPlatformAdmins} platform admin(s)` : ""}
        </span>
      </div>

      {error && (
        <div className="warning-box" role="alert">
          <ShieldAlert size={18} />
          <p>{error}</p>
          <Button variant="secondary" onClick={loadOverview}>Retry</Button>
        </div>
      )}

      {loading && !data ? (
        <div className="card empty">
          <Loader2 size={24} className="animate-spin" />
          <p>Loading platform metrics from database...</p>
        </div>
      ) : data ? (
        <>
          <div className="metrics">
            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/businesses")}>
              <div className="metric-top">
                <span className="metric-icon orange"><Building2 size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Total Businesses</p>
              <strong>{data.totalDealerships}</strong>
              <small>{data.activeDealerships} active · {data.pendingDealerships} pending</small>
            </button>

            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/businesses?status=active")}>
              <div className="metric-top">
                <span className="metric-icon green"><ShieldCheck size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Active Businesses</p>
              <strong>{data.activeDealerships}</strong>
              <small>{data.archivedDealerships} archived</small>
            </button>

            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/businesses?status=suspended")}>
              <div className="metric-top">
                <span className="metric-icon red"><ShieldAlert size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Suspended</p>
              <strong>{data.suspendedDealerships}</strong>
              <small>Non-destructive access hold</small>
            </button>

            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/subscriptions?status=active")}>
              <div className="metric-top">
                <span className="metric-icon blue"><Layers size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Active Subscriptions</p>
              <strong>{data.activeSubscriptions}</strong>
              <small>{data.trialSubscriptions} trial · {data.expiredSubscriptions} expired</small>
            </button>

            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/subscriptions?status=past_due")}>
              <div className="metric-top">
                <span className="metric-icon amber"><Clock size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Past Due</p>
              <strong>{data.pastDueSubscriptions}</strong>
              <small>Grace policy monitored</small>
            </button>

            <button type="button" className="metric-card clickable" style={{ textAlign: "left" }} onClick={() => navigate("/platform/users")}>
              <div className="metric-top">
                <span className="metric-icon purple"><Users size={17} /></span>
                <ArrowUpRight size={15} />
              </div>
              <p>Platform Users</p>
              <strong>{data.totalActiveUsers}</strong>
              <small>{data.totalTenantUsers} business · {data.totalPlatformAdmins} admin</small>
            </button>
          </div>

          {/* Edition & Subscription Distribution Pipeline */}
          <div className="card workboard-summary">
            <div className="card-head">
              <h2>Businesses by Edition</h2>
              <span className="floor-count">Click any edition to view assigned businesses</span>
              <Link to="/platform/editions" className="text-link">
                Manage Editions <ArrowRight size={13} />
              </Link>
            </div>
            <div className="pipeline" style={{ gridTemplateColumns: `repeat(${Math.max(4, data.businessesByEdition.length)}, minmax(0, 1fr))` }}>
              {data.businessesByEdition.map((ed, idx) => {
                const tones = ["orange", "blue", "green", "purple"]
                const pct = data.totalDealerships > 0 ? Math.round((ed.count / data.totalDealerships) * 100) : 0
                return (
                  <button
                    key={ed.key}
                    type="button"
                    className={`pipeline-stage clickable ${tones[idx % tones.length]}`}
                    style={{ textAlign: "left" }}
                    onClick={() => navigate(`/platform/businesses?edition=${ed.key}`)}
                  >
                    <span className="stage-label">
                      <i /> {ed.name}
                    </span>
                    <div>
                      <strong>{ed.count}</strong>
                      <ArrowRight size={14} />
                    </div>
                    <div className="stage-track">
                      <span style={{ width: `${Math.max(pct, ed.count > 0 ? 12 : 0)}%` }} />
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="dashboard-main-grid">
            {/* Recently Onboarded Businesses */}
            <div className="card">
              <CardHead title="Recent Tenant Registrations" count={data.recentTenants.length}>
                <Link to="/platform/businesses" className="text-link">
                  View all businesses <ArrowRight size={13} />
                </Link>
              </CardHead>
              {data.recentTenants.length === 0 ? (
                <div className="empty">
                  <h3>No businesses registered yet</h3>
                  <p>Onboard your first automotive business to populate platform telemetry.</p>
                </div>
              ) : (
                <div className="table-scroll" role="region" aria-label="Recent tenant registrations" tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">BUSINESS</th>
                        <th scope="col">EDITION</th>
                        <th scope="col">STATUS</th>
                        <th scope="col">SUBSCRIPTION</th>
                        <th scope="col">REGISTERED</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentTenants.map((t) => (
                        <tr key={t.id} className="clickable" onClick={() => navigate(`/platform/businesses/${t.id}`)}>
                          <td>
                            <strong>{t.name}</strong>
                            <span className="cell-sub">{t.code} · {t.city || "—"}</span>
                          </td>
                          <td>{t.edition_name || "AutoCare Workshop"}</td>
                          <td><Badge>{t.status === "active" ? "Active" : t.status === "pending" ? "Pending" : "Cancelled"}</Badge></td>
                          <td><Badge>{t.subscription_status === "active" ? "Active" : t.subscription_status === "past_due" ? "Pending" : t.subscription_status}</Badge></td>
                          <td>{new Date(t.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Businesses Requiring Attention */}
            <div className="card attention-card">
              <div className="card-head">
                <h2>
                  Businesses Requiring Attention
                  <span className="attention-count">{data.businessesRequiringAttention.length}</span>
                </h2>
              </div>
              <p className="card-intro">Suspended accounts, pending activations, and past-due or expiring subscriptions.</p>
              {data.businessesRequiringAttention.length === 0 ? (
                <div className="empty" style={{ padding: "36px 20px" }}>
                  <ShieldCheck size={24} />
                  <p>All registered businesses are active and in good subscription standing.</p>
                </div>
              ) : (
                data.businessesRequiringAttention.map((item) => (
                  <Link key={item.id} to={`/platform/businesses/${item.id}`} className="attention-item">
                    <span className={`attention-icon ${item.status === "suspended" ? "red" : "amber"}`}>
                      <AlertTriangle size={15} />
                    </span>
                    <div>
                      <strong>{item.name} ({item.code})</strong>
                      <p>
                        Status: {item.status} · Subscription: {item.subscription_status}
                        {item.suspension_reason ? ` — ${item.suspension_reason}` : ""}
                      </p>
                      <small>{item.edition_name || "AutoCare"} · {item.city || "—"}</small>
                    </div>
                    <ArrowRight size={14} />
                  </Link>
                ))
              )}
              <Link to="/platform/subscriptions" className="card-bottom-link">
                Review all subscriptions <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className="dashboard-bottom-grid">
            {/* Business Growth Over Time + Subscription Distribution */}
            <div className="card revenue-card">
              <CardHead title="Business Growth & Subscription Status">
                <Link to="/platform/usage" className="text-link">Usage Analytics <ArrowRight size={13} /></Link>
              </CardHead>
              <div className="revenue-overview">
                <div>
                  <small>REGISTERED BUSINESS GROWTH BY MONTH</small>
                  <h3>{data.totalDealerships} <span>total onboarded businesses</span></h3>
                </div>
                <div className="chart-legend">
                  <span><i /> Monthly onboardings</span>
                </div>
              </div>
              {data.growthSeries.length === 0 ? (
                <div className="empty" style={{ padding: "28px" }}><p>No onboarding history recorded.</p></div>
              ) : (
                <div className="chart">
                  <div className="chart-plot">
                    <div className="gridlines"><i /><i /><i /></div>
                    <div className="bars">
                      {data.growthSeries.map((pt, i) => {
                        const hPct = Math.max(18, Math.round((pt.registrations / maxGrowth) * 100))
                        return (
                          <div className="bar-column" key={pt.period}>
                            <div className="bar-pair" style={{ height: `${hPct}%` }} title={`${pt.period}: ${pt.registrations} business(es)`}>
                              <div className={`bar-solid ${i === data.growthSeries.length - 1 ? "current" : ""}`} />
                            </div>
                            <small>{pt.period}</small>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
              <div className="revenue-footer">
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "11px", color: "var(--muted)" }}>
                  {data.subscriptionDistribution.map((sd) => (
                    <button
                      key={sd.status}
                      type="button"
                      className="record-link"
                      onClick={() => navigate(`/platform/subscriptions?status=${sd.status}`)}
                    >
                      {sd.label}: <strong>{sd.count}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Recent Administrative Actions */}
            <div className="card">
              <CardHead title="Recent Platform & Tenant Actions" count={data.recentPlatformEvents.length}>
                <Link to="/platform/audit-logs" className="text-link">
                  Audit Logs <ArrowRight size={13} />
                </Link>
              </CardHead>
              {data.recentPlatformEvents.length === 0 ? (
                <div className="empty" style={{ padding: "32px" }}><p>No administrative events recorded yet.</p></div>
              ) : (
                <div className="activity-list">
                  {data.recentPlatformEvents.slice(0, 7).map((ev) => {
                    const targetHref = ev.dealership_id
                      ? `/platform/businesses/${ev.dealership_id}`
                      : `/platform/audit-logs?action=${encodeURIComponent(ev.action)}`
                    return (
                      <Link key={ev.id} to={targetHref} className="activity-row">
                        <span className={`activity-dot ${ev.action.includes("SUSPEND") ? "orange" : "blue"}`} />
                        <div>
                          <strong>{ev.action}</strong>
                          <p>
                            {ev.dealership_name ? `${ev.dealership_name} (${ev.dealership_code}) · ` : ""}
                            Actor: {ev.actor_name || "System"}
                          </p>
                        </div>
                        <small>{new Date(ev.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</small>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </>
  )
}
