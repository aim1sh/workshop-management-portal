import { useState, useEffect, useRef, type FormEvent } from "react"
import { Link, useNavigate, useLocation } from "react-router-dom"
import {
  ArrowLeft,
  Car,
  Wrench,
  UserCheck,
  Search,
  CheckCircle2,
  History,
  Calendar,
  Gauge,
  User,
  Sparkles,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react"
import { Button, PageHeading, AppSelect, Badge } from "../../components/ui"
import { type Booking, type Job } from "../../data"
import { fetchBackendApi } from "../../api/client"

interface NewWorkOrderPageProps {
  jobs: Job[]
  setJobs: React.Dispatch<React.SetStateAction<Job[]>>
  bookings: Booking[]
  services: { Service: string; [key: string]: any }[]
  technicians?: string[]
  notify: (msg: string) => void
}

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

interface VehicleSearchResult {
  id: string
  plate: string
  make: string
  model: string
  vehicle: string
  year: number | null
  vin: string
  engineNumber: string
  mileage: number | null
  customerId: string | null
  customerName: string
  customerPhone: string
}

export function NewWorkOrderPage({
  jobs,
  setJobs,
  bookings,
  services,
  technicians = [],
  notify,
}: NewWorkOrderPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sourceType, setSourceType] = useState<"walkin" | "booking">("walkin")
  const [selectedBookingId, setSelectedBookingId] = useState("")

  const defaultTech = technicians && technicians.length > 0 ? technicians[0] : "Unassigned"

  // Rapid Intake search state
  const [rapidSearchQuery, setRapidSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<VehicleSearchResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [isAutoFilled, setIsAutoFilled] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const searchContainerRef = useRef<HTMLDivElement>(null)

  // Service history state
  const [serviceHistory, setServiceHistory] = useState<ServiceHistoryItem[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [isHistoryExpanded, setIsHistoryExpanded] = useState(true)

  // Form state
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [vehicleId, setVehicleId] = useState<string | null>(null)
  const [customer, setCustomer] = useState("")
  const [phone, setPhone] = useState("")
  const [vehicle, setVehicle] = useState("")
  const [plate, setPlate] = useState("")
  const [vin, setVin] = useState("")
  const [engineNumber, setEngineNumber] = useState("")
  const [service, setService] = useState("")
  const [technician, setTechnician] = useState(defaultTech)
  const [priority, setPriority] = useState("Normal")
  const [odometer, setOdometer] = useState("")
  const [fuelLevel, setFuelLevel] = useState("1/2")
  const [dueTime, setDueTime] = useState("05:00 PM")
  const [complaint, setComplaint] = useState("")
  const [notes, setNotes] = useState("")

  const defaultServices = [
    "General Diagnostics",
    "Oil & filter change",
    "Brake inspection & pad replacement",
    "Suspension overhaul",
    "Wheel alignment & balancing",
    "AC service & refrigerant recharge",
    "Periodic 10,000 km Maintenance",
  ]
  const serviceOptions =
    services && services.length > 0
      ? services.map((s) => s.Service).filter(Boolean)
      : defaultServices

  const serviceSelectOptions = serviceOptions.map((s) => ({ value: s, label: s }))

  const technicianSelectOptions =
    technicians && technicians.length > 0
      ? technicians.map((t) => ({ value: t, label: t }))
      : [{ value: "Unassigned", label: "Unassigned / General Queue" }]

  const fuelSelectOptions = [
    { value: "Reserve", label: "Reserve / Low" },
    { value: "1/4", label: "1/4 Tank" },
    { value: "1/2", label: "1/2 Tank" },
    { value: "3/4", label: "3/4 Tank" },
    { value: "Full", label: "Full Tank" },
  ]

  const prioritySelectOptions = [
    { value: "Normal", label: "Normal" },
    { value: "High", label: "High" },
    { value: "Urgent", label: "Urgent (Express Bay)" },
  ]

  const bookingSelectOptions = bookings.map((b) => ({
    value: b.id,
    label: `${b.id} · ${b.customer} · ${b.vehicle} (${b.plate}) · ${b.service}`,
  }))

  // Handle outside click for search suggestions
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  // Auto-search if plate was passed in query parameter (e.g. from VehiclesPage)
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const plateParam = params.get("plate")
    if (plateParam) {
      setRapidSearchQuery(plateParam)
      performSearch(plateParam, true)
    }
  }, [location.search])

  // Rapid debounce search on plate or phone
  const performSearch = async (queryText: string, autoSelectFirst = false) => {
    const q = queryText.trim()
    if (!q || q.length < 2) {
      setSearchResults([])
      setShowDropdown(false)
      return
    }

    setIsSearching(true)
    try {
      const res = await fetchBackendApi<{ items: VehicleSearchResult[] }>(
        `vehicles/search?q=${encodeURIComponent(q)}`
      )
      const items = res?.items || []
      setSearchResults(items)
      setShowDropdown(items.length > 0)

      if (autoSelectFirst && items.length > 0) {
        handleSelectVehicle(items[0])
      }
    } catch (err) {
      console.warn("Rapid intake search failed:", err)
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }

  // Fetch real database service history for vehicle
  const loadVehicleHistory = async (targetIdOrPlate: string) => {
    setHistoryLoading(true)
    try {
      const res = await fetchBackendApi<{
        vehicle: any
        history: ServiceHistoryItem[]
        total: number
      }>(`vehicles/${encodeURIComponent(targetIdOrPlate)}/history`)
      if (res) {
        setServiceHistory(res.history || [])
        setIsHistoryExpanded(true)
      }
    } catch (err) {
      console.warn("Failed to load vehicle service history:", err)
      setServiceHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }

  // Populate form from vehicle selection (<90s rapid check-in outcome)
  const handleSelectVehicle = (item: VehicleSearchResult) => {
    setCustomerId(item.customerId || null)
    setVehicleId(item.id || null)
    setCustomer(item.customerName || "")
    setPhone(item.customerPhone || "")
    setVehicle(item.vehicle || `${item.make} ${item.model}`.trim())
    setPlate(item.plate || "")
    setVin(item.vin || "")
    setEngineNumber(item.engineNumber || "")
    if (item.mileage) {
      setOdometer(String(item.mileage))
    }
    setIsAutoFilled(true)
    setShowDropdown(false)
    setRapidSearchQuery(`${item.plate} · ${item.vehicle} · ${item.customerName}`)

    // Load actual service history
    loadVehicleHistory(item.id || item.plate)
    notify(`Loaded vehicle ${item.plate} and customer record.`)
  }

  // Reset auto-filled profile
  const handleClearAutoFill = () => {
    setCustomerId(null)
    setVehicleId(null)
    setCustomer("")
    setPhone("")
    setVehicle("")
    setPlate("")
    setVin("")
    setEngineNumber("")
    setOdometer("")
    setIsAutoFilled(false)
    setRapidSearchQuery("")
    setServiceHistory([])
    setSearchResults([])
  }

  // When a booking is selected, auto-populate details
  const handleBookingSelect = (bId: string) => {
    setSelectedBookingId(bId)
    const b = bookings.find((item) => item.id === bId)
    if (b) {
      setCustomer(b.customer || "")
      setPhone(b.phone || "")
      setVehicle(b.vehicle || "")
      setPlate(b.plate || "")
      setService(b.service || serviceOptions[0])
      setTechnician(b.technician || defaultTech)
      setIsAutoFilled(true)
      if (b.plate) {
        loadVehicleHistory(b.plate)
      }
    }
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSubmitting(true)

    const payload = {
      customer: customer.trim(),
      phone: phone.trim(),
      vehicle: vehicle.trim(),
      plate: plate.trim().toUpperCase(),
      vin: vin.trim(),
      engineNumber: engineNumber.trim(),
      service: service || serviceOptions[0],
      technician: technician || defaultTech,
      status: "Checked In",
      priority,
      due: dueTime || "05:00 PM",
      amount: 0,
      odometer: Number(odometer) || 45000,
      fuelLevel,
      customerComplaint: complaint.trim(),
      notes: notes.trim(),
      customerId,
      vehicleId,
    }

    try {
      const created = await fetchBackendApi<Job>("work-orders", {
        method: "POST",
        body: JSON.stringify({
          customer: payload.customer,
          phone: payload.phone,
          vehicle: payload.vehicle,
          plate: payload.plate,
          vin: payload.vin,
          engineNumber: payload.engineNumber,
          service: payload.service,
          technician: payload.technician,
          priority: payload.priority,
          due: payload.due,
          amount: 0,
          odometer: payload.odometer,
          fuelLevel: payload.fuelLevel,
          customerComplaint: payload.customerComplaint,
          notes: payload.notes,
          customerId: payload.customerId,
          vehicleId: payload.vehicleId,
        }),
      })

      // Ensure full Job fields
      const fullJob: Job = {
        ...payload,
        id: created.id || created.jobReference || `PP-MEC-2026-${String(jobs.length + 1).padStart(4, "0")}`,
        jobReference: created.jobReference || created.id,
        status: created.status || "Checked In",
        internalNotes: payload.notes,
      }

      setJobs((prev) => [...prev, fullJob])
      notify(`Job card ${fullJob.jobReference || fullJob.id} generated and saved to PostgreSQL.`)
      navigate(`/work-orders/${fullJob.id}`)
    } catch (err: any) {
      console.warn("API create work order error:", err)
      const fallbackRef = `PP-MEC-2026-${String(jobs.length + 1).padStart(4, "0")}`
      const fallbackJob: Job = {
        id: fallbackRef,
        jobReference: fallbackRef,
        customer: payload.customer,
        vehicle: payload.vehicle,
        plate: payload.plate,
        service: payload.service,
        technician: payload.technician,
        status: "Checked In",
        priority: payload.priority,
        due: payload.due,
        amount: 0,
        internalNotes: payload.notes,
      }
      setJobs((prev) => [...prev, fallbackJob])
      notify(`Job card ${fallbackRef} created (offline fallback).`)
      navigate(`/work-orders/${fallbackJob.id}`)
    } finally {
      setIsSubmitting(false)
    }
  }

  const selectedBookingOption =
    bookingSelectOptions.find((o) => o.value === selectedBookingId) || null
  const selectedFuelOption =
    fuelSelectOptions.find((o) => o.value === fuelLevel) || fuelSelectOptions[2]
  const selectedServiceOption =
    serviceSelectOptions.find((o) => o.value === (service || serviceOptions[0])) ||
    serviceSelectOptions[0]
  const selectedTechnicianOption =
    technicianSelectOptions.find((o) => o.value === technician) ||
    technicianSelectOptions[0]
  const selectedPriorityOption =
    prioritySelectOptions.find((o) => o.value === priority) ||
    prioritySelectOptions[0]

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", paddingBottom: 50 }}>
      <PageHeading
        title="Vehicle Intake & Job Card"
        description="Rapid reception check-in (<90s), service history inspection, and mechanical job card generation."
      >
        <Link to="/work-orders">
          <Button type="button">
            <ArrowLeft size={16} />
            Back to Work Orders
          </Button>
        </Link>
      </PageHeading>

      <div className="card">
        <div className="card-head">
          <h2>
            <Wrench size={18} style={{ color: "var(--brand)" }} />
            Mechanical Service Reception (DEP-MEC)
          </h2>
        </div>

        {/* Source Toggle: Walk-in vs Existing Booking */}
        <div
          style={{
            display: "flex",
            gap: 12,
            padding: "14px 24px",
            background: "#fafbfc",
            borderBottom: "1px solid var(--border)",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 600, color: "#667182" }}>
            Intake Source:
          </span>
          <button
            type="button"
            className={`btn ${sourceType === "walkin" ? "btn-primary" : ""}`}
            style={{ fontSize: 11, padding: "6px 12px", minHeight: 30 }}
            onClick={() => setSourceType("walkin")}
          >
            <Car size={14} />
            Direct Walk-in / Rapid Intake
          </button>
          <button
            type="button"
            className={`btn ${sourceType === "booking" ? "btn-primary" : ""}`}
            style={{ fontSize: 11, padding: "6px 12px", minHeight: 30 }}
            onClick={() => setSourceType("booking")}
          >
            <UserCheck size={14} />
            Scheduled Appointment / Booking
          </button>
        </div>

        {/* Rapid Intake Auto-Search Bar (REQ-MEC-03: <90s Check-in Target) */}
        {sourceType === "walkin" && (
          <div
            ref={searchContainerRef}
            style={{
              padding: "16px 24px",
              background: isAutoFilled ? "#f0fdf4" : "#f8fafc",
              borderBottom: "1px solid var(--border)",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label
                htmlFor="rapid-search-input"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: isAutoFilled ? "#15803d" : "#334155",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Sparkles size={14} style={{ color: isAutoFilled ? "#16a34a" : "var(--brand)" }} />
                Rapid Profile Lookup (Search Registration Plate or Customer Phone)
              </label>
              {isAutoFilled && (
                <button
                  type="button"
                  onClick={handleClearAutoFill}
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: "2px 8px", color: "#64748b" }}
                >
                  <RotateCcw size={12} style={{ marginRight: 4 }} />
                  Clear Selection
                </button>
              )}
            </div>

            <div style={{ position: "relative" }}>
              <input
                id="rapid-search-input"
                type="text"
                value={rapidSearchQuery}
                placeholder="Type plate (e.g. LEA-2847, ISB-9988) or phone (e.g. 03001234567)..."
                onChange={(e) => {
                  setRapidSearchQuery(e.target.value)
                  performSearch(e.target.value)
                }}
                onFocus={() => {
                  if (searchResults.length > 0) setShowDropdown(true)
                }}
                style={{
                  width: "100%",
                  padding: "10px 14px 10px 38px",
                  fontSize: 13,
                  border: isAutoFilled ? "1px solid #86efac" : "1px solid var(--border)",
                  borderRadius: 6,
                  background: "#fff",
                }}
              />
              <Search
                size={16}
                style={{
                  position: "absolute",
                  left: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                }}
              />
              {isSearching && (
                <span
                  style={{
                    position: "absolute",
                    right: 12,
                    top: "50%",
                    transform: "translateY(-50%)",
                    fontSize: 11,
                    color: "#94a3b8",
                  }}
                >
                  Searching...
                </span>
              )}
            </div>

            {/* Dropdown Suggestions */}
            {showDropdown && searchResults.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 24,
                  right: 24,
                  zIndex: 50,
                  background: "#fff",
                  border: "1px solid var(--border)",
                  borderRadius: "0 0 6px 6px",
                  boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1)",
                  maxHeight: 260,
                  overflowY: "auto",
                }}
              >
                {searchResults.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleSelectVehicle(item)}
                    style={{
                      padding: "10px 14px",
                      borderBottom: "1px solid #f1f5f9",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}
                  >
                    <div>
                      <strong style={{ fontFamily: "monospace", color: "var(--brand)", marginRight: 8 }}>
                        {item.plate}
                      </strong>
                      <span style={{ fontWeight: 500, color: "#1e293b", marginRight: 8 }}>
                        {item.vehicle} {item.year ? `(${item.year})` : ""}
                      </span>
                      <span style={{ fontSize: 11, color: "#64748b" }}>
                        Owner: {item.customerName} {item.customerPhone ? `· ${item.customerPhone}` : ""}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: "#10b981", fontWeight: 600 }}>
                      Select & Auto-fill →
                    </span>
                  </div>
                ))}
              </div>
            )}

            {isAutoFilled && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  marginTop: 8,
                  fontSize: 11,
                  color: "#166534",
                }}
              >
                <CheckCircle2 size={13} style={{ color: "#16a34a" }} />
                <span>Existing customer & vehicle record identified. Mileage, VIN, and engine number linked.</span>
              </div>
            )}
          </div>
        )}

        <form className="form" onSubmit={handleSubmit} style={{ padding: "20px 24px" }}>
          {/* If from booking: select booking */}
          {sourceType === "booking" && (
            <div
              style={{
                background: "var(--orange-bg)",
                border: "1px solid #fed7aa",
                borderRadius: 8,
                padding: "16px",
                marginBottom: 20,
              }}
            >
              <label
                htmlFor="wo-booking-select"
                style={{
                  display: "block",
                  marginBottom: 8,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#7c2d12",
                }}
              >
                Scheduled Booking
              </label>
              <AppSelect
                inputId="wo-booking-select"
                name="booking"
                value={selectedBookingOption}
                onChange={(opt: any) => handleBookingSelect(opt?.value || "")}
                options={bookingSelectOptions}
                placeholder="Search by ID, customer name, vehicle, or plate..."
                isSearchable
                isClearable
              />
              <small style={{ color: "#9a3412", marginTop: 6, display: "block" }}>
                Selecting an appointment pre-populates customer and vehicle details.
              </small>
            </div>
          )}

          {/* Section 1: Customer & Vehicle Profile (REQ-MEC-01) */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 18, marginBottom: 18 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <User size={15} /> Customer & Vehicle Profile (REQ-MEC-01)
            </h3>
            <div className="form-grid">
              <label htmlFor="wo-customer">
                Customer Name <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-customer"
                  name="customer"
                  required
                  placeholder="e.g. Zain Malik"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  autoComplete="name"
                />
              </label>

              <label htmlFor="wo-phone">
                Phone Number (Digits only)
                <input
                  id="wo-phone"
                  name="phone"
                  type="tel"
                  placeholder="03001234567"
                  value={phone}
                  onKeyDown={(e) => {
                    if (
                      !/[0-9]/.test(e.key) &&
                      !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)
                    ) {
                      e.preventDefault()
                    }
                  }}
                  onInput={(e) => {
                    e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "")
                  }}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  autoComplete="tel"
                />
              </label>

              <label htmlFor="wo-vehicle">
                Vehicle Make & Model <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-vehicle"
                  name="vehicle"
                  required
                  placeholder="e.g. Toyota Corolla GLi"
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                />
              </label>

              <label htmlFor="wo-plate">
                Registration Plate <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-plate"
                  name="plate"
                  required
                  placeholder="e.g. LEA-2847"
                  value={plate}
                  onChange={(e) => {
                    const clean = e.target.value.toUpperCase()
                    setPlate(clean)
                  }}
                  onBlur={() => {
                    if (plate.trim() && !isAutoFilled) {
                      loadVehicleHistory(plate.trim())
                    }
                  }}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </label>

              <label htmlFor="wo-vin">
                VIN / Chassis Number
                <input
                  id="wo-vin"
                  name="vin"
                  placeholder="e.g. JT123456789012345"
                  value={vin}
                  onChange={(e) => setVin(e.target.value)}
                />
              </label>

              <label htmlFor="wo-engine">
                Engine Number (REQ-MEC-01)
                <input
                  id="wo-engine"
                  name="engineNumber"
                  placeholder="e.g. 1NZ-FE-49281"
                  value={engineNumber}
                  onChange={(e) => setEngineNumber(e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Section 2: Vehicle Complete Service History (REQ-MEC-02) */}
          {plate.trim() && (
            <div
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: 8,
                background: "#f8fafc",
                padding: "14px 16px",
                marginBottom: 20,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  cursor: "pointer",
                }}
                onClick={() => setIsHistoryExpanded(!isHistoryExpanded)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <History size={16} style={{ color: "var(--brand)" }} />
                  <strong style={{ fontSize: 13, color: "#1e293b" }}>
                    Service History: {plate} ({serviceHistory.length} Previous Visit{serviceHistory.length === 1 ? "" : "s"})
                  </strong>
                  {serviceHistory.length > 0 && (
                    <Badge>{serviceHistory[0].status}</Badge>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748b", fontSize: 11 }}>
                  <span>{isHistoryExpanded ? "Collapse" : "Expand"}</span>
                  {isHistoryExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </div>
              </div>

              {isHistoryExpanded && (
                <div style={{ marginTop: 12 }}>
                  {historyLoading ? (
                    <p style={{ fontSize: 11, color: "#64748b", margin: 0 }}>
                      Querying PostgreSQL service records...
                    </p>
                  ) : serviceHistory.length === 0 ? (
                    <div
                      style={{
                        padding: "12px",
                        background: "#fff",
                        border: "1px dashed #cbd5e1",
                        borderRadius: 6,
                        fontSize: 11,
                        color: "#64748b",
                      }}
                    >
                      First recorded workshop visit for vehicle <strong>{plate}</strong>. No previous job cards found.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" }}>
                      {serviceHistory.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            background: "#fff",
                            border: "1px solid #e2e8f0",
                            borderRadius: 6,
                            padding: "8px 12px",
                            fontSize: 11,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <strong style={{ fontFamily: "monospace", color: "var(--brand)" }}>
                                {item.jobReference}
                              </strong>
                              <Badge>{item.status}</Badge>
                              <span style={{ color: "#64748b" }}>
                                <Calendar size={10} style={{ display: "inline", marginRight: 2 }} />
                                {new Date(item.createdAt).toLocaleDateString("en-PK", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                            </div>
                            <span style={{ fontWeight: 600, color: "#0f172a" }}>
                              {item.totalAmount > 0 ? `PKR ${item.totalAmount.toLocaleString()}` : "—"}
                            </span>
                          </div>
                          <div style={{ color: "#334155" }}>
                            <strong>{item.serviceSummary}</strong>
                            {item.technician && <span style={{ color: "#64748b", marginLeft: 8 }}>· Tech: {item.technician}</span>}
                            {item.odometer && <span style={{ color: "#64748b", marginLeft: 8 }}>· {item.odometer.toLocaleString()} km</span>}
                          </div>
                          {item.customerComplaint && (
                            <div style={{ color: "#64748b", fontSize: 10, marginTop: 2 }}>
                              <em>Complaint: "{item.customerComplaint}"</em>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 3: Intake Inspection & Condition (REQ-MEC-03) */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 18, marginBottom: 18 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <Gauge size={15} /> Intake Inspection & Customer Complaints (REQ-MEC-03)
            </h3>
            <div className="form-grid">
              <label htmlFor="wo-odometer">
                Odometer Reading (km) <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-odometer"
                  name="odometer"
                  type="number"
                  required
                  min="0"
                  placeholder="e.g. 45200"
                  value={odometer}
                  onChange={(e) => setOdometer(e.target.value)}
                />
              </label>

              <div>
                <label
                  htmlFor="wo-fuel"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Fuel Level <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                </label>
                <AppSelect
                  inputId="wo-fuel"
                  name="fuel"
                  value={selectedFuelOption}
                  onChange={(opt: any) => setFuelLevel(opt?.value || "1/2")}
                  options={fuelSelectOptions}
                  isSearchable={false}
                />
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <label htmlFor="wo-complaint">
                Customer Complaint & Symptoms <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <textarea
                  id="wo-complaint"
                  name="complaint"
                  required
                  rows={2}
                  placeholder="Detailed customer symptoms (e.g. squeaking brakes, engine check light on cold start, suspension thudding)..."
                  value={complaint}
                  onChange={(e) => setComplaint(e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Section 4: Workshop Dispatch & Schedule */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 18, marginBottom: 18 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <Wrench size={15} /> Primary Service & Bay Dispatch
            </h3>
            <div className="form-grid">
              <div>
                <label
                  htmlFor="wo-service"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Primary Service <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                </label>
                <AppSelect
                  inputId="wo-service"
                  name="service"
                  value={selectedServiceOption}
                  onChange={(opt: any) => setService(opt?.value || serviceOptions[0])}
                  options={serviceSelectOptions}
                  placeholder="Select primary service..."
                  isSearchable
                />
              </div>

              <div>
                <label
                  htmlFor="wo-technician"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Assigned Technician <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                </label>
                <AppSelect
                  inputId="wo-technician"
                  name="technician"
                  value={selectedTechnicianOption}
                  onChange={(opt: any) => setTechnician(opt?.value || defaultTech)}
                  options={technicianSelectOptions}
                  placeholder="Select technician..."
                  isSearchable
                />
              </div>

              <div>
                <label
                  htmlFor="wo-priority"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Priority
                </label>
                <AppSelect
                  inputId="wo-priority"
                  name="priority"
                  value={selectedPriorityOption}
                  onChange={(opt: any) => setPriority(opt?.value || "Normal")}
                  options={prioritySelectOptions}
                  isSearchable={false}
                />
              </div>

              <label htmlFor="wo-due">
                Promised Due Time
                <input
                  id="wo-due"
                  name="due"
                  type="text"
                  placeholder="05:00 PM"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Section 5: Internal Notes */}
          <div style={{ marginBottom: 20 }}>
            <label htmlFor="wo-internal-notes">
              Internal Workshop Notes (Optional)
              <textarea
                id="wo-internal-notes"
                name="notes"
                rows={2}
                placeholder="Specific instructions for bay technicians, parts status, or customer preferences..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          {/* Form Actions */}
          <div className="form-actions">
            <Button
              type="button"
              variant="ghost"
              onClick={() => navigate(-1)}
              disabled={isSubmitting}
            >
              <ArrowLeft size={15} />
              Back
            </Button>
            <Button
              type="button"
              onClick={() => navigate("/work-orders")}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Generating Job Card..." : "Create Mechanical Job Card"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
