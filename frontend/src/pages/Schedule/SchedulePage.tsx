import { Link } from "react-router-dom"
import { ArrowUpRight } from "lucide-react"
import { type Job } from "../../data"
import { Avatar, Badge, PageHeading, CardHead, Button } from "../../components/ui"

export function SchedulePage({
  jobs,
  setJobs,
  notify,
  technicians = [],
}: {
  jobs: Job[]
  setJobs: (j: Job[]) => void
  notify: (s: string) => void
  technicians?: string[]
}) {
  return (
    <>
      <PageHeading
        title="Schedule & assignments"
        description="Give every job the right technician and enough time."
      />
      <div className="schedule-grid">
        {technicians.length > 0 ? (
          technicians.map((n, i) => (
            <div className="card" key={n}>
              <CardHead title={n}>
                <Avatar name={n} color={i} />
              </CardHead>
              <div className="form">
                <Badge>On duty</Badge>
                <p className="muted">09:00–18:00 · Shift on duty</p>
                {jobs
                  .filter((j) => j.technician === n)
                  .map((j) => (
                    <div className="assignment" key={j.id}>
                      <Link className="text-link" to={`/work-orders/${j.id}`}>
                        {j.id}
                        <ArrowUpRight size={14} />
                      </Link>
                      <h3>{j.vehicle}</h3>
                      <p>{j.service}</p>
                      <Badge>{j.status}</Badge>
                      <label>
                        Reassign technician
                        <select
                          value={j.technician}
                          onChange={(e) => {
                            if (
                              jobs.filter((x) => x.technician === e.target.value)
                                .length >= 3
                            ) {
                              notify(
                                "Capacity warning: technician already has three active jobs.",
                              )
                              return
                            }
                            setJobs(
                              jobs.map((x) =>
                                x.id === j.id
                                  ? { ...x, technician: e.target.value }
                                  : x,
                              ),
                            )
                            notify("Assignment updated.")
                          }}
                        >
                          {technicians.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  ))}
              </div>
            </div>
          ))
        ) : (
          <div
            className="card empty"
            style={{
              padding: "48px 16px",
              textAlign: "center",
              gridColumn: "1 / -1",
            }}
          >
            <h3>No technicians scheduled</h3>
            <p className="muted" style={{ margin: "8px 0 16px" }}>
              Invite employees to your workshop team to manage bay assignments and scheduling.
            </p>
            <Link to="/employees">
              <Button variant="primary">Invite Employee</Button>
            </Link>
          </div>
        )}
      </div>
    </>
  )
}
