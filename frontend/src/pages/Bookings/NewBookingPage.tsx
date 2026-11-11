import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, CalendarDays, AlertCircle } from "lucide-react"
import { Button, PageHeading, AppSelect } from "../../components/ui"
import { bookingConflict } from "../../domain"
import { type Booking } from "../../data"
import { fetchBackendApi } from "../../api/client"

interface NewBookingPageProps {
  bookings: Booking[]
  setBookings: React.Dispatch<React.SetStateAction<Booking[]>>
  services: { Service: string; [key: string]: any }[]
  technicians?: string[]
  notify: (msg: string) => void
}

export function NewBookingPage({
  bookings,
  setBookings,
  services,
  technicians = [],
  notify,
}: NewBookingPageProps) {
  const navigate = useNavigate()
  const [conflictError, setConflictError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const defaultServices = [
    "Periodic Maintenance",
    "Oil & filter change",
    "Brake inspection & pad replacement",
    "Suspension & steering inspection",
    "Wheel alignment & balancing",
    "Engine tuning & diagnostics",
    "AC performance check",
  ]
  const serviceOptions =
    services && services.length > 0
      ? services.map((s) => s.Service).filter(Boolean)
      : defaultServices

  const serviceSelectOptions = serviceOptions.map((s) => ({ value: s, label: s }))
  const [service, setService] = useState(serviceOptions[0])

  const technicianSelectOptions =
    technicians && technicians.length > 0
      ? technicians.map((t) => ({ value: t, label: t }))
      : [{ value: "Unassigned", label: "Unassigned / General Queue" }]
  const [technician, setTechnician] = useState(
    technicians && technicians.length > 0 ? technicians[0] : "Unassigned"
  )

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setConflictError("")
    const f = new FormData(e.currentTarget)
    const time = String(f.get("time"))
    const date = String(f.get("date"))
    const defaultTech = technicians && technicians.length > 0 ? technicians[0] : "Unassigned"
    const tech = technician || String(f.get("technician") || defaultTech)
    const serv = service || String(f.get("service") || serviceOptions[0])

    if (
      tech !== "Unassigned" &&
      bookingConflict(bookings, {
        time,
        technician: tech,
        date,
      })
    ) {
      setConflictError(
        `Scheduling conflict: ${tech} already has an active booking around ${time} on ${date}. Please select another time or technician.`
      )
      notify("Scheduling conflict: choose another technician or time.")
      return
    }

    setIsSubmitting(true)
    const payload = {
      customer: String(f.get("customer") || "").trim(),
      phone: String(f.get("phone") || "").trim(),
      vehicle: String(f.get("vehicle") || "").trim(),
      plate: String(f.get("plate") || "").trim().toUpperCase(),
      service: serv,
      time,
      date,
      technician: tech,
      notes: String(f.get("notes") || "").trim(),
    }

    try {
      const created = await fetchBackendApi<Booking>("bookings", {
        method: "POST",
        body: JSON.stringify(payload),
      })
      setBookings((prev) => [...prev, created])
      notify("Booking confirmed and saved to PostgreSQL.")
      navigate("/bookings")
    } catch (_err) {
      // Fallback for seamless offline handling
      const fallbackBooking: Booking = {
        id: `BK-${1048 + bookings.length}`,
        customer: payload.customer,
        phone: payload.phone,
        vehicle: payload.vehicle,
        plate: payload.plate,
        service: payload.service,
        time,
        date,
        technician: tech,
        status: "Pending",
        source: "Manual",
      }
      setBookings((prev) => [...prev, fallbackBooking])
      notify("Booking created (offline fallback).")
      navigate("/bookings")
    } finally {
      setIsSubmitting(false)
    }
  }

  const selectedServiceOption =
    serviceSelectOptions.find((o) => o.value === service) || serviceSelectOptions[0]
  const selectedTechnicianOption =
    technicianSelectOptions.find((o) => o.value === technician) || technicianSelectOptions[0]

  return (
    <div style={{ maxWidth: 880, margin: "0 auto", paddingBottom: 40 }}>
      <PageHeading
        title="New Booking"
        description="Schedule a customer appointment with service bay and technician allocation."
      >
        <Link to="/bookings">
          <Button type="button">
            <ArrowLeft size={16} />
            Back to Bookings
          </Button>
        </Link>
      </PageHeading>

      <div className="card">
        <div className="card-head">
          <h2>
            <CalendarDays size={18} style={{ color: "var(--brand)" }} />
            Appointment Details
          </h2>
        </div>

        {conflictError && (
          <div
            className="warning-box"
            role="status"
            style={{ margin: "16px 25px 0" }}
          >
            <AlertCircle size={18} style={{ color: "#d97a7a" }} />
            <p>{conflictError}</p>
          </div>
        )}

        <form className="form" onSubmit={handleSubmit}>
          <p className="muted" style={{ margin: 0 }}>
            Schedule a visit at AutoCare Workshop. New bookings require confirmation.
          </p>

          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Customer Information
            </h3>
            <div className="form-grid">
              <label htmlFor="booking-customer">
                Customer name <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-customer"
                  name="customer"
                  required
                  placeholder="Full name (e.g. Zain Malik)"
                  autoComplete="name"
                />
              </label>
              <label htmlFor="booking-phone">
                Phone number <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-phone"
                  name="phone"
                  required
                  pattern="[0-9+ ()-]{10,16}"
                  placeholder="0300 1234567"
                  autoComplete="tel"
                />
              </label>
            </div>
          </div>

          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Vehicle Information
            </h3>
            <div className="form-grid">
              <label htmlFor="booking-vehicle">
                Vehicle <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-vehicle"
                  name="vehicle"
                  required
                  placeholder="e.g. Toyota Corolla"
                />
              </label>
              <label htmlFor="booking-plate">
                Registration <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-plate"
                  name="plate"
                  required
                  placeholder="e.g. LEA-2847"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              </label>
            </div>
          </div>

          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Service & Assignment
            </h3>
            <div className="form-grid">
              <div>
                <label
                  htmlFor="booking-service"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Service <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                </label>
                <AppSelect
                  inputId="booking-service"
                  name="service"
                  value={selectedServiceOption}
                  onChange={(opt: any) => setService(opt?.value || serviceOptions[0])}
                  options={serviceSelectOptions}
                  placeholder="Select service..."
                  isSearchable
                />
              </div>
              <div>
                <label
                  htmlFor="booking-technician"
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontSize: 11,
                    color: "#7c899a",
                    lineHeight: 1.6,
                  }}
                >
                  Technician <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                </label>
                <AppSelect
                  inputId="booking-technician"
                  name="technician"
                  value={selectedTechnicianOption}
                  onChange={(opt: any) =>
                    setTechnician(
                      opt?.value || (technicians && technicians.length > 0 ? technicians[0] : "Unassigned")
                    )
                  }
                  options={technicianSelectOptions}
                  placeholder="Select technician..."
                  isSearchable
                />
              </div>
            </div>
          </div>

          <div style={{ borderBottom: "1px solid var(--border)", paddingBottom: 16 }}>
            <h3 style={{ fontSize: 13, color: "#4f5a6a", marginBottom: 14 }}>
              Appointment Date & Time
            </h3>
            <div className="form-grid">
              <label htmlFor="booking-date">
                Date <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-date"
                  name="date"
                  type="date"
                  defaultValue="2024-10-24"
                  required
                />
              </label>
              <label htmlFor="booking-time">
                Time · 09:00–18:00 <span aria-hidden="true" style={{ color: "var(--brand)" }}>*</span>
                <input
                  id="booking-time"
                  name="time"
                  type="time"
                  min="09:00"
                  max="17:00"
                  step="1800"
                  defaultValue="12:00"
                  required
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="booking-notes">
              Customer notes
              <textarea
                id="booking-notes"
                name="notes"
                placeholder="What does the customer need help with? Specific symptoms or requests..."
              />
            </label>
          </div>

          <div className="form-actions">
            <Button
              type="button"
              onClick={() => navigate("/bookings")}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create booking"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
