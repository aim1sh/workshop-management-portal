import { useState, useEffect } from "react"
import { ChartNoAxesCombined } from "lucide-react"
import { money, stages, type Job, type Row } from "../../data"
import { Badge, PageHeading, CardHead } from "../../components/ui"
import { financeSummary } from "../../domain"
import { Revenue } from "../Overview/OverviewPage"
import { fetchBackendApi } from "../../api/client"

interface ReportsProps {
  jobs: Job[]
  invoices: Row[]
}

export function ReportsPage({ jobs, invoices }: ReportsProps) {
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
  const currentMonth = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })
  const [period, setPeriod] = useState(currentMonth)

  const activeStages = stages.filter((s) => jobs.some((j) => j.status === s))

  return (
    <>
      <PageHeading
        title="Reports & analytics"
        description="Understand your workshop, with clearly defined business metrics."
      >
        <select
          aria-label="Report period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option value={currentMonth}>{currentMonth}</option>
          <option value="October 2024">October 2024</option>
          <option value="September 2024">September 2024</option>
        </select>
      </PageHeading>

      {period === "September 2024" ? (
        <div className="card empty">
          <ChartNoAxesCombined size={32} />
          <h2>No report data for September</h2>
          <p>No financial records exist for this period.</p>
        </div>
      ) : (
        <>
          <div className="report-summary">
            {[
              [
                "Collected payments",
                money(finance.collected),
                "Confirmed recorded payments",
              ],
              [
                "Issued invoice value",
                money(finance.invoiced),
                "Excludes drafts and voided invoices",
              ],
              [
                "Outstanding receivables",
                money(finance.outstanding),
                "Issued invoices less recorded payments",
              ],
            ].map((m) => (
              <div className="card report-metric" key={m[0]}>
                <p>{m[0]}</p>
                <h2>{m[1]}</h2>
                <small>{m[2]}</small>
              </div>
            ))}
          </div>
          <div className="dashboard-bottom-grid">
            <Revenue invoices={invoices} periodProp={period} />
            <div className="card">
              <CardHead title="Work-order status distribution" />
              <div className="form">
                {activeStages.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "32px 16px", color: "var(--muted)" }}>
                    <p style={{ margin: "0 0 6px 0", fontWeight: 600 }}>No work orders in this period</p>
                    <small>Work order status distribution will populate as jobs are registered.</small>
                  </div>
                ) : (
                  activeStages.map((s) => (
                    <div className="report-line" key={s}>
                      <Badge>{s}</Badge>
                      <strong>
                        {jobs.filter((j) => j.status === s).length} jobs
                      </strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
