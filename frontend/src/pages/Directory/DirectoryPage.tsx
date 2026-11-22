import { useState } from "react"
import { useLocation } from "react-router-dom"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  ShieldCheck,
} from "lucide-react"
import { directories, type Row } from "../../data"
import { Badge, Button, Modal, PageHeading, FilterBar } from "../../components/ui"

export function DirectoryPage({
  name,
  section: _section,
  config,
  onAdd,
  notify,
  canCreate = true,
  searchPlaceholder,
}: {
  name: string
  section: string
  config: typeof directories[string]
  onAdd: (r: Row) => void
  notify: (s: string) => void
  canCreate?: boolean
  searchPlaceholder?: string
}) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState(
    new URLSearchParams(useLocation().search).get("status") || "",
  )
  const [sort, setSort] = useState("")
  const [asc, setAsc] = useState(true)
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState<Row | null>(null)

  const configRows = config?.rows || []
  const columns = config?.columns || []
  const action = config?.action || "Add"
  const description = config?.description || ""

  const rows = configRows
    .filter(
      (r) =>
        (!status || r.Status === status) &&
        Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort
        ? String(a[sort]).localeCompare(String(b[sort]), undefined, {
            numeric: true,
          }) * (asc ? 1 : -1)
        : 0,
    )

  const statuses = Array.from(
    new Set(configRows.map((r) => r.Status).filter(Boolean)),
  ).map(String)

  const paged = rows.slice((page - 1) * 8, page * 8)
  const pages = Math.max(1, Math.ceil(rows.length / 8))

  return (
    <>
      <PageHeading title={name} description={description}>
        <Button onClick={() => notify("CSV export generated.")}>
          <Download size={16} />
          Export CSV
        </Button>
        {action && canCreate !== false && (
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={17} />
            {action}
          </Button>
        )}
      </PageHeading>
      <div className="card">
        <FilterBar
          search={search}
          setSearch={setSearch}
          status={status}
          setStatus={setStatus}
          statuses={statuses}
          placeholder={searchPlaceholder}
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c}
                    onClick={() => {
                      if (sort === c) setAsc(!asc)
                      else {
                        setSort(c)
                        setAsc(true)
                      }
                    }}
                  >
                    <span>
                      {c.toUpperCase()}
                      {sort === c ? (asc ? " ↑" : " ↓") : ""}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paged.map((row, i) => (
                <tr
                  key={i}
                  className="interactive-row"
                  onClick={() => setSelected(row)}
                >
                  {columns.map((col) => (
                    <td key={col}>
                      {col === "Status" ? (
                        <Badge>{row[col]}</Badge>
                      ) : (
                        <span>{String(row[col] ?? "")}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="empty-cell">
                    No matching records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="table-footer">
          <span>
            {rows.length === 0
              ? "Showing 0 records"
              : `Showing ${(page - 1) * 8 + 1}–${Math.min(page * 8, rows.length)} of ${rows.length} records`}
          </span>
          <div className="pagination">
            <Button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button
              onClick={() => setPage(Math.min(pages, page + 1))}
              disabled={page >= pages}
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      {adding && (
        <Modal title={action} onClose={() => setAdding(false)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const newRow: Row = {}
              columns.forEach((c) => {
                newRow[c] = String(fd.get(c) || "")
              })
              onAdd(newRow)
              setAdding(false)
            }}
          >
            <p className="muted">
              Add a new record to the workshop database.
            </p>
            <div className="form-grid">
              {columns.map((c) => (
                <label key={c}>
                  {c}
                  <input name={c} required placeholder={`Enter ${c}`} />
                </label>
              ))}
            </div>
            <div className="form-actions">
              <Button type="button" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit">
                Save record
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {selected && (
        <Modal title={`${name} details`} onClose={() => setSelected(null)}>
          <div className="form">
            <div className="detail-grid">
              {columns.map((c) => (
                <div key={c}>
                  <small>{c}</small>
                  <strong>{String(selected[c] ?? "-")}</strong>
                </div>
              ))}
            </div>
            <div className="warning-box">
              <ShieldCheck size={18} />
              Record details are read-only in this directory view.
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
