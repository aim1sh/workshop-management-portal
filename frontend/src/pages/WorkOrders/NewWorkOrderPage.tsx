import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, Car, Wrench, UserCheck } from "lucide-react"
import { Button, PageHeading, AppSelect } from "../../components/ui"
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

export function NewWorkOrderPage({
  jobs,
  setJobs,
  bookings,
  services,
  technicians = [],
  notify,
}: NewWorkOrderPageProps) {
  const navigate = useNavigate()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sourceType, setSourceType] = useState<"walkin" | "booking">("walkin")
  const [selectedBookingId, setSelectedBookingId] = useState("")

  const defaultTech = technicians && technicians.length > 0 ? technicians[0] : "Unassigned"

  // Form state
  const [customer, setCustomer] = useState("")
  const [phone, setPhone] = useState("")
  const [vehicle, setVehicle] = useState("")
  const [plate, setPlate] = useState("")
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
      service: service || serviceOptions[0],
      technician: technician || defaultTech,
      status: "Checked In",
      priority,
      due: dueTime || "05:00 PM",
      amount: 0,
      odometer: Number(odometer) || 42000,
      fuelLevel,
      customerComplaint: complaint.trim(),
      notes: notes.trim(),
    }

    try {
      const created = await fetchBackendApi<Job>("work-orders", {
        method: "POST",
        body: JSON.stringify({
          customer: payload.customer,
          phone: payload.phone,
          vehicle: payload.vehicle,
          plate: payload.plate,
          service: payload.service,
          technician: payload.technician,
          due: payload.due,
          amount: 0,
          notes: [payload.customerComplaint, payload.notes].filter(Boolean).join("\n---\n"),
        }),
      })

      // Ensure full Job fields
      const fullJob: Job = {
        ...payload,
        id: created.id || `WO-${2045 + jobs.length}`,
        status: created.status || "Checked In",
        internalNotes: payload.notes,
      }

      setJobs((prev) => [...prev, fullJob])
      notify("Work order created and recorded in PostgreSQL.")
      navigate(`/work-orders/${fullJob.id}`)
    } catch (_err) {
      // Fallback for seamless offline handling
      const fallbackJob: Job = {
        id: `WO-${2044 + jobs.length}`,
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
      notify("Work order created (offline fallback).")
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
    <div style={{ maxWidth: 880, margin: "0 auto", paddingBottom: 40 }}>
      <PageHeading
        title="New Work Order"
        description="Create an intake job card when a vehicle arrives for service."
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
            Vehicle Intake & Check-in
          </h2>
        </div>

        {/* Source Toggle: Walk-in vs Existing Booking */}
        <div
          style={{
            display: "flex",
            gap: 12,
            padding: "16px 25px",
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
            Direct Walk-in
          </button>
          <button
            type="button"
            className={`btn ${sourceType === "booking" ? "btn-primary" : ""}`}
            style={{ fontSize: 11, padding: "6px 12px", minHeight: 30 }}
            onClick={() => setSourceType("booking")}
          >
            <UserCheck size={14} />
            From Existing Booking
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <p className="muted" style={{ margin: 0 }}>
            A booking is not a work order. Create a separate intake record when the
            vehicle arrives at the workshop.
          </p>

          {/* If from booking: select booking */}
          {sourceType === "booking" && (
            <div
              style={{
                background: "var(--orange-bg)",
                border: "1px solid #fed7aa",
                borderRadius: 8,
                padding: "16px",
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
                Customer / scheduled booking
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
                Selecting a booking will automatically pre-fill customer, vehicle, and technician details below.
              </small>
            </div>
          )}

          {/* Section 1: Customer & Vehicle Information */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Customer & Vehicle Details
            </h3>
            <div className="form-grid">
              <label htmlFor="wo-customer">
                Customer name <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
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
                Phone number (digits only)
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
                Vehicle <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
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
                Registration plate <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-plate"
                  name="plate"
                  required
                  placeholder="e.g. LEA-2847"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </label>
            </div>
          </div>

          {/* Section 2: Intake Condition & Complaint */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Intake Inspection & Condition
            </h3>
            <div className="form-grid">
              <label htmlFor="wo-odometer">
                Odometer reading (km) <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="wo-odometer"
                  name="odometer"
                  type="number"
                  required
                  min="0"
                  placeholder="42000"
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
                  Fuel level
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
                Customer complaint <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <textarea
                  id="wo-complaint"
                  name="complaint"
                  required
                  placeholder="Describe the requested work, reported symptoms, or customer complaint..."
                  value={complaint}
                  onChange={(e) => setComplaint(e.target.value)}
                />
              </label>
            </div>
          </div>

          {/* Section 3: Workshop Dispatch & Schedule */}
          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Service & Workshop Dispatch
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
                  Primary service <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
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
                  Assigned technician <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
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
                Promised completion time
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

          {/* Section 4: Internal Notes */}
          <div>
            <label htmlFor="wo-internal-notes">
              Internal workshop notes (optional)
              <textarea
                id="wo-internal-notes"
                name="notes"
                placeholder="Specific instructions for bay technicians, parts status, or customer preferences..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          {/* Actions */}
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
              {isSubmitting ? "Creating..." : "Create work order"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
