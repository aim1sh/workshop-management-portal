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
import { downloadCsv } from "../../utils/csv"

export function DirectoryPage({
  name,
  section: _section,
  config,
  onAdd,
  notify,
  canCreate = true,
  allowAdd = true,
  searchPlaceholder,
  renderAddModal,
}: {
  name: string
  allowAdd?: boolean
  section: string
  config: typeof directories[string]
  onAdd: (r: Row) => void
  notify: (s: string) => void
  canCreate?: boolean
  searchPlaceholder?: string
  renderAddModal?: (onClose: () => void, onSave: (r: Row) => void) => React.ReactNode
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
        <Button
          onClick={() => {
            const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
            const dateStr = new Date().toISOString().slice(0, 10)
            downloadCsv(`${slug}-${dateStr}.csv`, columns, rows)
            notify(`Exported ${rows.length} ${name.toLowerCase()} record(s) to CSV.`)
          }}
        >
          <Download size={16} />
          Export CSV
        </Button>
        {allowAdd && canCreate !== false && action && (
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

      {adding && renderAddModal ? (
        renderAddModal(
          () => setAdding(false),
          (newRow) => {
            onAdd(newRow)
            setAdding(false)
          }
        )
      ) : adding && (
        <Modal title={action} onClose={() => setAdding(false)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const newRow: Row = {}
              columns.forEach((c) => {
                const val = String(fd.get(c) || "")
                if (
                  /(amount|price|cost|total|balance)/i.test(c) &&
                  !val.startsWith("PKR") &&
                  !isNaN(Number(val)) &&
                  val !== ""
                ) {
                  newRow[c] = `PKR ${Number(val).toLocaleString("en-PK")}`
                } else {
                  newRow[c] = val
                }
              })
              onAdd(newRow)
              setAdding(false)
            }}
          >
            <p className="muted">
              Add a new record to the workshop database.
            </p>
            <div className="form-grid">
              {columns.map((c) => {
                const isAmountOrNum = /(amount|price|cost|total|balance|quantity|visits|vehicles|mileage|year)/i.test(c)
                const isDate = /(date|issued|due|arrival|ends)/i.test(c)
                const isPhone = /phone/i.test(c)
                const isStatus = /status/i.test(c)
                const isWorkshop = /workshop/i.test(c)

                if (isStatus) {
                  return (
                    <label key={c}>
                      {c}
                      <select name={c} defaultValue="Recorded">
                        <option value="Recorded">Recorded</option>
                        <option value="Approved">Approved</option>
                        <option value="Pending">Pending</option>
                        <option value="Unpaid">Unpaid</option>
                        <option value="Paid">Paid</option>
                        <option value="Draft">Draft</option>
                        <option value="Active">Active</option>
                      </select>
                    </label>
                  )
                }

                if (isDate) {
                  return (
                    <label key={c}>
                      {c} (Calendar Date)
                      <input
                        type="date"
                        name={c}
                        required
                        defaultValue={new Date().toISOString().split("T")[0]}
                        onKeyDown={(e) => {
                          if (e.key !== "Tab") {
                            e.preventDefault()
                          }
                        }}
                        onClick={(e) => {
                          try {
                            ;(e.currentTarget as any).showPicker?.()
                          } catch {}
                        }}
                        style={{ cursor: "pointer" }}
                      />
                    </label>
                  )
                }

                if (isPhone) {
                  return (
                    <label key={c}>
                      {c}
                      <input
                        type="tel"
                        name={c}
                        required
                        placeholder="e.g. 0300 1234567"
                        onKeyDown={(e) => {
                          if (
                            !/[0-9+\s()-]/.test(e.key) &&
                            !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)
                          ) {
                            e.preventDefault()
                          }
                        }}
                        onInput={(e) => {
                          e.currentTarget.value = e.currentTarget.value.replace(/[^0-9+\s()-]/g, "")
                        }}
                      />
                    </label>
                  )
                }

                if (isAmountOrNum) {
                  const isInteger = /(quantity|visits|vehicles|year)/i.test(c)
                  return (
                    <label key={c}>
                      {c} {isInteger ? "" : "(PKR)"}
                      <input
                        type="number"
                        step={isInteger ? "1" : "0.01"}
                        min="0"
                        name={c}
                        required
                        placeholder={isInteger ? "1" : "0.00"}
                        defaultValue={isInteger ? "1" : ""}
                        onKeyDown={(e) => {
                          if (["e", "E", "+", "-"].includes(e.key)) {
                            e.preventDefault()
                          }
                        }}
                        onInput={(e) => {
                          if (e.currentTarget.value && Number(e.currentTarget.value) < 0) {
                            e.currentTarget.value = "0"
                          }
                        }}
                      />
                    </label>
                  )
                }

                const isRefCol = /^(invoice|estimate|reference|po|offer|redemption|sku)$/i.test(c.trim())
                const autoRef = isRefCol
                  ? `${c.trim().slice(0, 3).toUpperCase()}-${String(Date.now()).slice(-4)}`
                  : ""

                return (
                  <label key={c}>
                    {c}
                    <input
                      name={c}
                      required
                      placeholder={isRefCol ? autoRef : `Enter ${c}`}
                      defaultValue={isWorkshop ? "AutoCare Workshop" : autoRef}
                    />
                  </label>
                )
              })}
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
