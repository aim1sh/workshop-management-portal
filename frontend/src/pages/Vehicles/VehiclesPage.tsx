import { useState, useEffect } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Car,
  History,
  Wrench,
  User,
  Phone,
  Gauge,
  Calendar,
  Hash,
} from "lucide-react"
import { directories, type Row } from "../../data"
import { Badge, Button, Modal, PageHeading, FilterBar } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface ServiceHistoryItem {
  id: string
  jobReference: string
  serviceSummary: string
  customerComplaint: string
  status: string
  priority: string
  odometer: number | null
  fuelLevel: string
  technician: string
  createdAt: string
  completedAt: string | null
  deliveredAt: string | null
  totalAmount: number
  tasks: Array<{ title: string; laborMinutes: number; isCompleted: boolean }>
  parts: Array<{ partName: string; sku: string; quantity: number; unitCost: number }>
}

export function VehiclesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.vehicles
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState(
    new URLSearchParams(location.search).get("status") || ""
  )
  const [sort, setSort] = useState("")
  const [asc, setAsc] = useState(true)
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [selectedVehicle, setSelectedVehicle] = useState<Row | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [serviceHistory, setServiceHistory] = useState<ServiceHistoryItem[]>([])
  const [vehicleDetails, setVehicleDetails] = useState<any>(null)

  const configRows = config?.rows || []
  const columns = config?.columns || [
    "Vehicle",
    "Registration",
    "Customer",
    "Year",
    "Mileage",
    "Engine Number",
    "Last service",
  ]
  const action = config?.action || "Add Vehicle"
  const description = config?.description || "Every vehicle, with its complete workshop history."

  const rows = configRows
    .filter(
      (r) =>
        (!status || r.Status === status) &&
        Object.values(r).join(" ").toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      sort
        ? String(a[sort]).localeCompare(String(b[sort]), undefined, {
            numeric: true,
          }) * (asc ? 1 : -1)
        : 0
    )

  const paged = rows.slice((page - 1) * 8, page * 8)
  const pages = Math.max(1, Math.ceil(rows.length / 8))

  // Fetch real service history when a vehicle row is selected
  useEffect(() => {
    if (!selectedVehicle) {
      setServiceHistory([])
      setVehicleDetails(null)
      return
    }

    const targetKey = selectedVehicle.id || selectedVehicle.Registration
    if (!targetKey) return

    setHistoryLoading(true)
    fetchBackendApi<{ vehicle: any; history: ServiceHistoryItem[]; total: number }>(
      `vehicles/${encodeURIComponent(String(targetKey))}/history`
    )
      .then((res) => {
        if (res) {
          setServiceHistory(res.history || [])
          setVehicleDetails(res.vehicle || null)
        }
      })
      .catch((err) => {
        console.warn("Failed to load vehicle service history:", err)
        setServiceHistory([])
      })
      .finally(() => {
        setHistoryLoading(false)
      })
  }, [selectedVehicle])

  const handleExportCsv = () => {
    const csvContent = [
      columns.join(","),
      ...rows.map((r) =>
        columns.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(",")
      ),
    ].join("\n")
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `vehicles-export-${new Date().toISOString().split("T")[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
    notify("Vehicles CSV export generated.")
  }

  return (
    <>
      <PageHeading title="Vehicles" description={description}>
        <Button onClick={handleExportCsv}>
          <Download size={16} />
          Export CSV
        </Button>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={17} />
          {action}
        </Button>
      </PageHeading>

      <div className="card">
        <FilterBar
          search={search}
          setSearch={setSearch}
          status={status}
          setStatus={setStatus}
          statuses={[]}
          placeholder="Search by registration plate, make, model, or customer..."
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
                    style={{ cursor: "pointer" }}
                  >
                    <span>
                      {c.toUpperCase()}
                      {sort === c ? (asc ? " ↑" : " ↓") : ""}
                    </span>
                  </th>
                ))}
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((row, i) => (
                <tr
                  key={i}
                  className="interactive-row"
                  onClick={() => setSelectedVehicle(row)}
                  style={{ cursor: "pointer" }}
                >
                  {columns.map((col) => (
                    <td key={col}>
                      {col === "Status" ? (
                        <Badge>{row[col]}</Badge>
                      ) : col === "Registration" ? (
                        <strong style={{ fontFamily: "monospace", letterSpacing: "0.5px" }}>
                          {String(row[col] ?? "")}
                        </strong>
                      ) : (
                        <span>{String(row[col] ?? "—")}</span>
                      )}
                    </td>
                  ))}
                  <td>
                    <Button
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedVehicle(row)
                      }}
                      style={{ fontSize: 11, padding: "4px 8px" }}
                    >
                      <History size={13} style={{ marginRight: 4 }} />
                      History
                    </Button>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 1} className="empty-cell">
                    No matching vehicles found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>
            {rows.length === 0
              ? "Showing 0 vehicles"
              : `Showing ${(page - 1) * 8 + 1}–${Math.min(page * 8, rows.length)} of ${rows.length} vehicles`}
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

      {/* Add Vehicle Modal */}
      {adding && (
        <Modal title="Register New Vehicle" onClose={() => setAdding(false)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const make = String(fd.get("make") || "").trim()
              const model = String(fd.get("model") || "").trim()
              const plate = String(fd.get("plate") || "").trim().toUpperCase()
              const year = String(fd.get("year") || "").trim()
              const mileage = String(fd.get("mileage") || "").trim()
              const customerName = String(fd.get("customer") || "").trim()
              const vin = String(fd.get("vin") || "").trim()
              const engineNumber = String(fd.get("engineNumber") || "").trim()

              if (!plate || !make || !model) {
                notify("Make, model, and registration plate are required.")
                return
              }

              const newRow: Row = {
                Vehicle: `${year ? year + " " : ""}${make} ${model}`.trim(),
                Registration: plate,
                Customer: customerName || "Walk-in",
                Year: year || "—",
                Mileage: mileage ? `${Number(mileage).toLocaleString()} km` : "—",
                VIN: vin || "—",
                "Engine Number": engineNumber || "—",
                "Last service": "—",
              }

              onAdd(newRow)
              setAdding(false)
              notify(`Vehicle ${plate} registered and saved to PostgreSQL.`)
            }}
          >
            <p className="muted">
              Add a comprehensive vehicle profile to the workshop DMS.
            </p>
            <div className="form-grid">
              <label>
                Make <span style={{ color: "var(--brand)" }}>*</span>
                <input name="make" required placeholder="e.g. Toyota, Honda, Hyundai" />
              </label>
              <label>
                Model <span style={{ color: "var(--brand)" }}>*</span>
                <input name="model" required placeholder="e.g. Corolla GLi, Civic Oriel" />
              </label>
              <label>
                Registration Plate <span style={{ color: "var(--brand)" }}>*</span>
                <input
                  name="plate"
                  required
                  placeholder="e.g. LEA-2847"
                  autoCapitalize="characters"
                />
              </label>
              <label>
                Model Year
                <input
                  type="number"
                  name="year"
                  min="1980"
                  max="2030"
                  placeholder="2022"
                  defaultValue="2022"
                />
              </label>
              <label>
                Current Odometer (km)
                <input type="number" min="0" name="mileage" placeholder="45000" />
              </label>
              <label>
                Customer / Owner Name
                <input name="customer" placeholder="e.g. Zain Malik" />
              </label>
              <label>
                VIN (Chassis Number)
                <input name="vin" placeholder="e.g. JT123456789012345" />
              </label>
              <label>
                Engine Number
                <input name="engineNumber" placeholder="e.g. 1NZ-FE-49201" />
              </label>
            </div>
            <div className="form-actions">
              <Button type="button" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit">
                Register Vehicle
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Vehicle Details & Real Service History Modal */}
      {selectedVehicle && (
        <Modal
          title={`Vehicle Profile & Service History: ${selectedVehicle.Registration || selectedVehicle.Vehicle}`}
          onClose={() => setSelectedVehicle(null)}
        >
          <div className="form" style={{ maxWidth: 840 }}>
            {/* Header / Summary Card */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
                background: "#f8fafc",
                padding: "16px",
                borderRadius: 8,
                border: "1px solid var(--border)",
              }}
            >
              <div>
                <small style={{ color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                  <Car size={13} /> Vehicle
                </small>
                <strong>{String(selectedVehicle.Vehicle ?? "—")}</strong>
              </div>
              <div>
                <small style={{ color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                  <Hash size={13} /> Plate
                </small>
                <strong style={{ fontFamily: "monospace" }}>
                  {String(selectedVehicle.Registration ?? "—")}
                </strong>
              </div>
              <div>
                <small style={{ color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                  <User size={13} /> Owner
                </small>
                <strong>{vehicleDetails?.owner || selectedVehicle.Customer || "Walk-in"}</strong>
                {vehicleDetails?.ownerPhone && (
                  <div style={{ fontSize: 11, color: "#64748b" }}>
                    <Phone size={10} style={{ display: "inline", marginRight: 3 }} />
                    {vehicleDetails.ownerPhone}
                  </div>
                )}
              </div>
              <div>
                <small style={{ color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                  <Gauge size={13} /> Mileage
                </small>
                <strong>{selectedVehicle.Mileage || "—"}</strong>
              </div>
              <div>
                <small style={{ color: "#64748b" }}>VIN</small>
                <span style={{ fontSize: 12, fontFamily: "monospace" }}>
                  {vehicleDetails?.vin || selectedVehicle.VIN || "—"}
                </span>
              </div>
              <div>
                <small style={{ color: "#64748b" }}>Engine Number</small>
                <span style={{ fontSize: 12, fontFamily: "monospace" }}>
                  {vehicleDetails?.engineNumber || selectedVehicle["Engine Number"] || "—"}
                </span>
              </div>
            </div>

            {/* Service History Header & Quick Intake Action */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 18,
                marginBottom: 10,
              }}
            >
              <h3 style={{ fontSize: 14, margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
                <History size={16} style={{ color: "var(--brand)" }} />
                PostgreSQL Service History ({serviceHistory.length} Record{serviceHistory.length === 1 ? "" : "s"})
              </h3>
              <Button
                variant="primary"
                style={{ fontSize: 11, padding: "5px 10px" }}
                onClick={() => {
                  const plate = selectedVehicle.Registration
                  setSelectedVehicle(null)
                  navigate(`/work-orders/new?plate=${encodeURIComponent(plate)}`)
                }}
              >
                <Wrench size={13} style={{ marginRight: 4 }} />
                New Intake for this Vehicle
              </Button>
            </div>

            {/* History Loading / Empty / List */}
            {historyLoading ? (
              <div style={{ padding: "30px", textAlign: "center", color: "#64748b" }}>
                Loading service records from database...
              </div>
            ) : serviceHistory.length === 0 ? (
              <div
                style={{
                  padding: "24px",
                  textAlign: "center",
                  background: "#fbfcfd",
                  border: "1px dashed #cbd5e1",
                  borderRadius: 6,
                  color: "#64748b",
                  fontSize: 12,
                }}
              >
                <Car size={24} style={{ margin: "0 auto 8px auto", opacity: 0.5 }} />
                <p style={{ margin: 0, fontWeight: 500 }}>No previous service records found for this vehicle.</p>
                <p style={{ margin: "4px 0 0 0", fontSize: 11, color: "#94a3b8" }}>
                  This vehicle has no completed or active job cards in the workshop database.
                </p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 380, overflowY: "auto" }}>
                {serviceHistory.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      padding: "12px 14px",
                      background: "#fff",
                      fontSize: 12,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        borderBottom: "1px solid #f1f5f9",
                        paddingBottom: 6,
                        marginBottom: 6,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ color: "var(--brand)", fontFamily: "monospace" }}>
                          {item.jobReference}
                        </strong>
                        <Badge>{item.status}</Badge>
                        <span style={{ color: "#64748b", fontSize: 11 }}>
                          <Calendar size={11} style={{ display: "inline", marginRight: 3 }} />
                          {new Date(item.createdAt).toLocaleDateString("en-PK", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>
                        {item.totalAmount > 0 ? `PKR ${item.totalAmount.toLocaleString()}` : "—"}
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <div>
                        <span style={{ color: "#64748b" }}>Service: </span>
                        <strong>{item.serviceSummary}</strong>
                        {item.customerComplaint && (
                          <div style={{ color: "#475569", fontSize: 11, marginTop: 2 }}>
                            <em>Complaint: "{item.customerComplaint}"</em>
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <span style={{ color: "#64748b" }}>Technician: </span>
                        <span>{item.technician}</span>
                        {item.odometer && (
                          <div style={{ fontSize: 11, color: "#64748b" }}>
                            Odometer: {item.odometer.toLocaleString()} km
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Consumed Parts Summary */}
                    {item.parts && item.parts.length > 0 && (
                      <div
                        style={{
                          marginTop: 6,
                          paddingTop: 6,
                          borderTop: "1px dashed #e2e8f0",
                          fontSize: 11,
                          color: "#334155",
                        }}
                      >
                        <span style={{ color: "#64748b", fontWeight: 600 }}>Parts Used: </span>
                        {item.parts.map((p, pIdx) => (
                          <span key={pIdx} style={{ marginRight: 8 }}>
                            {p.partName} ({p.quantity}x)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="form-actions" style={{ marginTop: 14 }}>
              <Button type="button" onClick={() => setSelectedVehicle(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
