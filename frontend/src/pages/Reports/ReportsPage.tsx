import { useState } from "react"
import { ChartNoAxesCombined } from "lucide-react"
import { money, stages, type Job, type Row } from "../../data"
import { Badge, PageHeading, CardHead } from "../../components/ui"
import { financeSummary } from "../../domain"
import { Revenue } from "../Overview/OverviewPage"

interface ReportsProps {
  jobs: Job[]
  invoices: Row[]
}

export function ReportsPage({ jobs, invoices }: ReportsProps) {
  const finance = financeSummary(invoices)
  const [period, setPeriod] = useState("October 2024")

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
          <option>October 2024</option>
          <option>September 2024</option>
        </select>
      </PageHeading>
      {period === "September 2024" ? (
        <div className="card empty">
          <ChartNoAxesCombined size={32} />
          <h2>No report data for September</h2>
          <p>Select October to explore the illustrative dataset.</p>
        </div>
      ) : (
        <>
          <div className="report-summary">
            {[
              [
                "Collected payments",
                money(finance.collected),
                "Confirmed illustrative payment events",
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
                <small>{m[2]} · Demo</small>
              </div>
            ))}
          </div>
          <div className="dashboard-bottom-grid">
            <Revenue invoices={invoices} />
            <div className="card">
              <CardHead title="Work-order status distribution" />
              <div className="form">
                {stages
                  .filter((s) => jobs.some((j) => j.status === s))
                  .map((s) => (
                    <div className="report-line" key={s}>
                      <Badge>{s}</Badge>
                      <strong>
                        {jobs.filter((j) => j.status === s).length} jobs
                      </strong>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
