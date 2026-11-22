import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import {
  ArrowUpRight,
  LayoutGrid,
  Plus,
} from "lucide-react"
import { stages, type Job } from "../../data"
import { Badge, Button, PageHeading, FilterBar } from "../../components/ui"

export function WorkOrdersPage({
  jobs,
  open,
  canCreate = true,
}: {
  jobs: Job[]
  open: (s: string) => void
  canCreate?: boolean
}) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState(
    new URLSearchParams(useLocation().search).get("status") || "",
  )
  const rows = jobs.filter(
    (j) =>
      (!status || j.status === status) &&
      Object.values(j).join(" ").toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <>
      <PageHeading
        title="Work orders"
        description="Manage the full journey, from check-in to handover."
      >
        <Link to="/workboard">
          <Button>
            <LayoutGrid size={16} />
            Workboard
          </Button>
        </Link>
        {canCreate !== false && (
          <Link to="/work-orders/new">
            <Button variant="primary">
              <Plus size={16} />
              New Work Order
            </Button>
          </Link>
        )}
      </PageHeading>
      <div className="card">
        <FilterBar
          search={search}
          setSearch={setSearch}
          status={status}
          setStatus={setStatus}
          statuses={stages}
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Work order",
                  "Vehicle",
                  "Customer",
                  "Technician",
                  "Expected completion",
                  "Status",
                  "",
                ].map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id}>
                  <td>
                    <Link className="text-link" to={`/work-orders/${j.id}`}>
                      {j.id}
                    </Link>
                  </td>
                  <td>
                    <strong>{j.vehicle}</strong>
                    <small className="cell-sub">{j.plate}</small>
                  </td>
                  <td>{j.customer}</td>
                  <td>{j.technician}</td>
                  <td>{j.due}</td>
                  <td>
                    <Badge>{j.status}</Badge>
                  </td>
                  <td>
                    <Link
                      to={`/work-orders/${j.id}`}
                      aria-label={`View ${j.id}`}
                    >
                      <ArrowUpRight size={16} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <div className="empty">No matching work orders.</div>
          )}
        </div>
        <div className="table-footer">
          {rows.length} work orders<span>Workshop floor records</span>
        </div>
      </div>
    </>
  )
}
