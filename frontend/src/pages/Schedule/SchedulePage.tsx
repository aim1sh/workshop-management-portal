import { Link } from "react-router-dom"
import { ArrowUpRight } from "lucide-react"
import { type Job } from "../../data"
import { Avatar, Badge, PageHeading, CardHead, Button } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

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
  const activeTechnicians = Array.from(
    new Set([...technicians, ...jobs.map((j) => j.technician).filter(Boolean)]),
  )

  return (
    <>
      <PageHeading
        title="Schedule & assignments"
        description="Give every job the right technician and enough time."
      />
      <div className="schedule-grid">
        {activeTechnicians.length > 0 ? (
          activeTechnicians.map((n, i) => (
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
                          onChange={async (e) => {
                            const nextTech = e.target.value
                            if (
                              jobs.filter((x) => x.technician === nextTech)
                                .length >= 3
                            ) {
                              notify(
                                "Capacity warning: technician already has three active jobs.",
                              )
                              return
                            }
                            try {
                              await fetchBackendApi(`work-orders/${(j as any).dbId || j.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ technician: nextTech }),
                              })
                              setJobs(
                                jobs.map((x) =>
                                  x.id === j.id
                                    ? { ...x, technician: nextTech }
                                    : x,
                                ),
                              )
                              notify(`Assigned ${j.id} to ${nextTech}.`)
                            } catch (err: any) {
                              notify(err?.message || "Failed to reassign technician.")
                            }
                          }}
                        >
                          {activeTechnicians.map((t) => (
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
