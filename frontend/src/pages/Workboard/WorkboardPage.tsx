import { useState } from "react"
import { Link } from "react-router-dom"
import {
  Clock3,
  Plus,
} from "lucide-react"
import { money, stages, type Job } from "../../data"
import { Avatar, Badge, Button, PageHeading, FilterBar } from "../../components/ui"

export function WorkboardPage({
  jobs,
  open,
  canCreate = true,
}: {
  jobs: Job[]
  open: (s: string) => void
  canCreate?: boolean
}) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")

  return (
    <>
      <PageHeading
        title="Workshop workboard"
        description="Every vehicle. Every stage. One shared view."
      >
        {canCreate !== false && (
          <Link to="/work-orders/new">
            <Button variant="primary">
              <Plus size={17} />
              New Work Order
            </Button>
          </Link>
        )}
      </PageHeading>
      <FilterBar
        search={search}
        setSearch={setSearch}
        status={status}
        setStatus={setStatus}
        statuses={stages}
      />
      <div className="board">
        {stages
          .filter((s) => !status || s === status)
          .map((s, i) => {
            const items = jobs.filter(
              (j) =>
                j.status === s &&
                Object.values(j)
                  .join(" ")
                  .toLowerCase()
                  .includes(search.toLowerCase()),
            )
            return (
              <div className="board-column" key={s}>
                <h3>
                  <i className={`board-dot dot-${i % 4}`} />
                  {s}
                  <span>{items.length}</span>
                </h3>
                <div className="board-cards">
                  {items.map((j) => (
                    <Link
                      to={`/work-orders/${j.id}`}
                      className="board-card"
                      key={j.id}
                    >
                      <div className="board-card-top">
                        <small>{j.id}</small>
                        <Badge>{j.priority}</Badge>
                      </div>
                      <h4>{j.vehicle}</h4>
                      <p>{j.plate}</p>
                      <small className="board-service">{j.service}</small>
                      <div className="board-card-foot">
                        <Avatar name={j.technician} color={i} />
                        <span>
                          <Clock3 size={13} />
                          {j.due}
                        </span>
                        <strong>{money(j.amount)}</strong>
                      </div>
                    </Link>
                  ))}
                  {items.length === 0 && (
                    <div className="board-empty">No vehicles in {s.toLowerCase()}</div>
                  )}
                </div>
              </div>
            )
          })}
      </div>
    </>
  )
}
