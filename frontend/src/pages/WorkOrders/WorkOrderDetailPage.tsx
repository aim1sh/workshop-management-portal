import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Download,
  FileCheck2,
  MessageSquare,
  Wrench,
} from "lucide-react"
import { money, stages, type Job } from "../../data"
import { Badge, Button, PageHeading } from "../../components/ui"
import { canAdvance } from "../../domain"

export function WorkOrderDetailPage({
  jobs,
  setJobs,
  notify,
}: {
  jobs: Job[]
  setJobs: (j: Job[]) => void
  notify: (s: string) => void
}) {
  const loc = useLocation()
  const job = jobs.find((j) => j.id === loc.pathname.split("/").pop())
  const [tab, setTab] = useState("Overview")

  if (!job)
    return (
      <div className="empty">
        <h2>Work order unavailable</h2>
        <p>This record does not exist in the current demo workshop.</p>
        <Link to="/work-orders">Back to work orders</Link>
      </div>
    )

  const next = stages[stages.indexOf(job.status) + 1]
  const checkField =
    tab === "Inspection" ? "inspectionChecks" : "completionChecks"
  const checks = job[checkField] || []
  const updateJob = (patch: Partial<Job>) =>
    setJobs(jobs.map((j) => (j.id === job.id ? { ...j, ...patch } : j)))

  return (
    <>
      <div className="back-link">
        <Link to="/work-orders">
          <ChevronLeft size={15} />
          Work orders
        </Link>
      </div>
      <PageHeading
        title={job.id}
        description={`${job.vehicle} · ${job.plate} · ${job.customer}`}
      >
        <Badge>{job.status}</Badge>
        <Button onClick={() => window.print()}>
          <Download size={16} />
          Print
        </Button>
        {next && (
          <Button
            variant="primary"
            disabled={!canAdvance(job.status)}
            onClick={() => {
              setJobs(
                jobs.map((j) => (j.id === job.id ? { ...j, status: next } : j)),
              )
              notify(`Demo status changed to ${next}.`)
            }}
          >
            {next}
            <ArrowRight size={16} />
          </Button>
        )}
      </PageHeading>
      {job.status === "Awaiting Approval" && (
        <div className="warning-box">
          <FileCheck2 size={18} />
          Customer authorization is required. A sent estimate does not authorize
          repairs; approval must be recorded by the backend.
        </div>
      )}
      <div className="card">
        <div className="job-progress">
          {[
            "Checked In",
            "Inspection",
            "Awaiting Approval",
            "In Progress",
            "Quality Check",
            "Ready for Pickup",
            "Delivered",
          ].map((s) => (
            <span
              key={s}
              className={
                stages.indexOf(s) <= stages.indexOf(job.status) ? "reached" : ""
              }
            >
              <Check size={13} />
              {s}
            </span>
          ))}
        </div>
        <div className="detail-grid job-meta">
          <div>
            <small>Assigned technician</small>
            <strong>{job.technician}</strong>
          </div>
          <div>
            <small>Expected completion</small>
            <strong>24 Oct · {job.due}</strong>
          </div>
          <div>
            <small>Priority</small>
            <strong>{job.priority}</strong>
          </div>
          <div>
            <small>Created</small>
            <strong>24 Oct 2024 · 09:00 AM</strong>
          </div>
        </div>
        <div className="detail-tabs">
          {[
            "Overview",
            "Inspection",
            "Job Tasks",
            "Parts & Labor",
            "Estimate & Approval",
            "Customer Updates",
            "Activity",
            "Completion",
          ].map((t) => (
            <button
              className={tab === t ? "selected" : ""}
              key={t}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="detail-content">
          {tab === "Overview" ? (
            <>
              <h2>Customer complaint & requested work</h2>
              <p>
                {job.service}. Inspect the vehicle and advise on required
                repairs before starting work.
              </p>
              <div className="detail-grid">
                <div>
                  <small>Odometer · intake record</small>
                  <strong>42,000 km · demo</strong>
                </div>
                <div>
                  <small>Fuel level</small>
                  <strong>Half tank</strong>
                </div>
                <div>
                  <small>Vehicle condition</small>
                  <strong>Inspection pending</strong>
                </div>
                <div>
                  <small>Intake photographs</small>
                  <strong>No photographs attached</strong>
                </div>
              </div>
              <h3>Internal workshop notes</h3>
              <textarea
                value={job.internalNotes || ""}
                onChange={(e) => updateJob({ internalNotes: e.target.value })}
                placeholder="Internal notes are never shared with the customer."
              />
              <Button
                onClick={() =>
                  notify("Internal note retained for this demo session.")
                }
              >
                Save note
              </Button>
            </>
          ) : tab === "Inspection" || tab === "Completion" ? (
            <>
              <h2>
                {tab === "Inspection"
                  ? "Vehicle inspection checklist"
                  : "Quality & handover checklist"}
              </h2>
              <p className="muted">
                Demo checklist · findings are not sent to customers.
              </p>
              {(tab === "Inspection"
                ? [
                    "Engine oil level",
                    "Brake pads & discs",
                    "Tire condition & pressure",
                    "Battery & electrical",
                    "AC cooling performance",
                  ]
                : [
                    "Work performed verified",
                    "Road test completed",
                    "No warning lights",
                    "Vehicle cleaned",
                    "Customer handover completed",
                  ]
              ).map((c) => (
                <label className="check-row" key={c}>
                  <input
                    type="checkbox"
                    checked={checks.includes(c)}
                    onChange={() =>
                      updateJob({
                        [checkField]: checks.includes(c)
                          ? checks.filter((v) => v !== c)
                          : [...checks, c],
                      })
                    }
                  />
                  {c}
                  {tab === "Inspection" && (
                    <select
                      aria-label={`${c} condition`}
                      value={job.inspectionConditions?.[c] || "Not assessed"}
                      onChange={(e) =>
                        updateJob({
                          inspectionConditions: {
                            ...job.inspectionConditions,
                            [c]: e.target.value,
                          },
                        })
                      }
                    >
                      <option>Not assessed</option>
                      <option>Good</option>
                      <option>Needs Attention</option>
                      <option>Urgent</option>
                      <option>Not Applicable</option>
                    </select>
                  )}
                </label>
              ))}
              <Button
                onClick={() => notify("Checklist retained in demo session.")}
              >
                Save checklist
              </Button>
            </>
          ) : tab === "Estimate & Approval" || tab === "Parts & Labor" ? (
            <>
              <h2>{tab}</h2>
              <p>{job.service}</p>
              <div className="estimate-line">
                <span>Illustrative service estimate</span>
                <strong>{money(job.amount)}</strong>
              </div>
              <div className="warning-box">
                <FileCheck2 size={18} />
                Estimate versions and customer authorization must be persisted
                by the backend. This page does not fabricate approval events.
              </div>
              <Link to="/estimates" className="text-link">
                View estimates
                <ArrowRight size={15} />
              </Link>
            </>
          ) : tab === "Job Tasks" ? (
            <>
              <h2>Assigned work</h2>
              <div className="task-line">
                <Wrench size={19} />
                <div>
                  <strong>{job.service}</strong>
                  <p>
                    {job.technician} · {job.priority} priority
                  </p>
                </div>
                <Badge>{job.status}</Badge>
              </div>
              <p className="muted">
                Task dependencies and time tracking require the task API.
              </p>
            </>
          ) : tab === "Activity" ? (
            <>
              <h2>Work-order activity</h2>
              <div className="activity-row">
                <span className="activity-dot orange" />
                <div>
                  <strong>Work order created</strong>
                  <p>24 Oct 2024 · Service advisor · demo record</p>
                </div>
              </div>
              <div className="activity-row">
                <span className="activity-dot blue" />
                <div>
                  <strong>Assigned to {job.technician}</strong>
                  <p>24 Oct 2024 · 09:05 AM · demo record</p>
                </div>
              </div>
            </>
          ) : (
            <div className="empty">
              <MessageSquare size={30} />
              <h3>No customer messages</h3>
              <p>
                No communication provider is connected. Internal notes remain
                private.
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
