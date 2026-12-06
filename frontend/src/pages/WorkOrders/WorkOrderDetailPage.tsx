import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Download,
  Edit2,
  FileCheck2,
  MessageSquare,
  Trash2,
  Wrench,
  AlertTriangle,
  Info,
} from "lucide-react"
import { stages, type Job } from "../../data"
import { Badge, Button, Modal, PageHeading, AppSelect, type SelectOption } from "../../components/ui"
import { canAdvance } from "../../domain"
import { fetchBackendApi } from "../../api/client"

export function WorkOrderDetailPage({
  jobs,
  setJobs,
  notify,
  currentUser,
  technicians = [],
}: {
  jobs: Job[]
  setJobs: React.Dispatch<React.SetStateAction<Job[]>> | ((j: Job[]) => void)
  notify: (s: string) => void
  currentUser?: any
  technicians?: string[]
}) {
  const loc = useLocation()
  const navigate = useNavigate()
  const job = jobs.find((j) => j.id === loc.pathname.split("/").pop())
  const [tab, setTab] = useState("Overview")
  const [isEditing, setIsEditing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteReason, setDeleteReason] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [authDecision, setAuthDecision] = useState<"approve" | "decline">("approve")
  const [authBy, setAuthBy] = useState("Customer (In Person / Phone)")
  const [authNotes, setAuthNotes] = useState("")
  const [authSubmitting, setAuthSubmitting] = useState(false)
  const [generatingInvoice, setGeneratingInvoice] = useState(false)

  const userRole = (currentUser?.role || currentUser?.roleCode || "").toLowerCase()
  const isTechnician = userRole === "technician"

  const defaultTechnicians = ["Ali Raza", "Usman Tariq", "Hamza Malik", "Bilal Qureshi", "Zain Abbas"]
  const allTechnicians = Array.from(new Set([...technicians, ...defaultTechnicians].filter(Boolean)))
  const technicianSelectOptions: SelectOption[] = allTechnicians.map((t) => ({
    value: t,
    label: t,
  }))

  // Edit fields state
  const [editCustomer, setEditCustomer] = useState("")
  const [editPhone, setEditPhone] = useState("")
  const [editVehicle, setEditVehicle] = useState("")
  const [editPlate, setEditPlate] = useState("")
  const [editService, setEditService] = useState("")
  const [editTechnician, setEditTechnician] = useState("")
  const [editPriority, setEditPriority] = useState("Normal")
  const [editDue, setEditDue] = useState("05:00 PM")
  const [editStatus, setEditStatus] = useState("Checked In")
  const [editNotes, setEditNotes] = useState("")

  if (!job)
    return (
      <div className="empty">
        <h2>Work order unavailable</h2>
        <p>This record does not exist in the workshop.</p>
        <Link to="/work-orders">
          <Button>
            <ArrowLeft size={16} />
            Back to work orders
          </Button>
        </Link>
      </div>
    )

  const next = stages[stages.indexOf(job.status) + 1]
  const checkField =
    tab === "Inspection" ? "inspectionChecks" : "completionChecks"
  const checks = job[checkField] || []
  const updateJob = (patch: Partial<Job>) => {
    if (typeof setJobs === "function") {
      setJobs((prev: Job[]) =>
        prev.map((j) => (j.id === job.id ? { ...j, ...patch } : j)),
      )
    }
  }

  const handleOpenEdit = () => {
    setEditCustomer(job.customer || "")
    setEditPhone((job as any).phone || "")
    setEditVehicle(job.vehicle || "")
    setEditPlate(job.plate || "")
    setEditService(job.service || "")
    setEditTechnician(job.technician || "Ali Raza")
    setEditPriority(job.priority || "Normal")
    setEditDue(job.due || "05:00 PM")
    setEditStatus(job.status || "Checked In")
    setEditNotes(job.internalNotes || "")
    setIsEditing(true)
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)

    const updatedJob: Job = {
      ...job,
      customer: editCustomer.trim(),
      vehicle: editVehicle.trim(),
      plate: editPlate.trim().toUpperCase(),
      service: editService.trim(),
      technician: editTechnician.trim(),
      priority: editPriority,
      due: editDue.trim(),
      status: editStatus,
      internalNotes: editNotes.trim(),
    }
    ;(updatedJob as any).phone = editPhone.trim()

    try {
      const response: any = await fetchBackendApi(`work-orders/${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          customer: updatedJob.customer,
          phone: (updatedJob as any).phone,
          vehicle: updatedJob.vehicle,
          plate: updatedJob.plate,
          service: updatedJob.service,
          priority: updatedJob.priority,
          status: updatedJob.status,
          technician: updatedJob.technician,
          notes: updatedJob.internalNotes,
          due: updatedJob.due,
        }),
      }).catch(() => null)

      if (response?.pendingApproval) {
        notify(
          response.message ||
            "Edits submitted to Service Advisor for authorization before taking effect.",
        )
      } else {
        updateJob(updatedJob)
        notify(`Work order ${job.id} updated successfully.`)
      }
      setIsEditing(false)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (isTechnician) {
      notify("Technicians are not authorized to delete work orders.")
      return
    }
    if (deleteReason.trim().length < 10) {
      notify("Please provide a deletion reason of at least 10 characters.")
      return
    }

    try {
      await fetchBackendApi(`work-orders/${job.id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: deleteReason.trim() }),
      })

      if (typeof setJobs === "function") {
        setJobs((prev: Job[]) => prev.filter((j) => j.id !== job.id))
      }
      notify(`Work order ${job.id} deleted. Audit reason saved to settings log.`)
      setIsDeleting(false)
      setDeleteReason("")
      navigate("/work-orders")
    } catch (err: any) {
      notify(err.message || "Failed to delete work order.")
    }
  }

  return (
    <>
      <div className="back-link">
        <Link to="/work-orders" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <ChevronLeft size={16} />
          Back to Work orders
        </Link>
      </div>
      <PageHeading
        title={job.id}
        description={`${job.vehicle} · ${job.plate} · ${job.customer}${job.jobReference ? ` · Job reference ${job.jobReference}` : ""}`}
      >
        <Badge>{job.status}</Badge>

        <Button onClick={handleOpenEdit}>
          <Edit2 size={15} />
          Edit
        </Button>

        {/* Technicians are strictly prohibited from deleting work orders */}
        {!isTechnician && (
          <Button
            onClick={() => {
              setDeleteReason("")
              setIsDeleting(true)
            }}
            style={{ color: "#ef4444" }}
          >
            <Trash2 size={15} />
            Delete
          </Button>
        )}

        <Button onClick={() => window.print()}>
          <Download size={16} />
          Print
        </Button>

        {job.status === "Awaiting Approval" && !isTechnician && (
          <Button variant="primary" onClick={() => setShowAuthModal(true)}>
            <FileCheck2 size={16} />
            Authorize Repairs
          </Button>
        )}

        {["Ready for Pickup", "Delivered"].includes(job.status) && !isTechnician && (
          <Button
            variant="primary"
            disabled={generatingInvoice}
            onClick={async () => {
              setGeneratingInvoice(true)
              try {
                const res = await fetchBackendApi<any>("invoices", {
                  method: "POST",
                  body: JSON.stringify({
                    workOrderNumber: (job as any).dbId || job.id,
                    customerName: job.customer,
                    customerPhone: (job as any).phone || "",
                    amount: Number(job.amount || 0),
                    status: "unpaid",
                    notes: `Generated from Work Order ${job.id}`,
                  }),
                })
                notify(`Invoice ${res?.reference || ""} generated for ${job.id}.`)
                navigate("/invoices")
              } catch (err: any) {
                notify(err?.message || "Failed to generate invoice.")
              } finally {
                setGeneratingInvoice(false)
              }
            }}
          >
            <FileCheck2 size={16} />
            {generatingInvoice ? "Generating..." : "Generate Invoice"}
          </Button>
        )}

        {next && (
          <Button
            variant="primary"
            disabled={!canAdvance(job.status)}
            onClick={() => {
              updateJob({ status: next })
              notify(`Status changed to ${next}.`)
            }}
          >
            {next}
            <ArrowRight size={16} />
          </Button>
        )}
      </PageHeading>

      {job.status === "Awaiting Approval" && (
        <div className="warning-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <FileCheck2 size={18} />
            Customer authorization is required before repairs can begin.
          </span>
          {!isTechnician && (
            <Button variant="primary" onClick={() => setShowAuthModal(true)}>
              Authorize Repairs
            </Button>
          )}
        </div>
      )}

      <div className="card">
        <div className="job-progress">
          {[
            "Checked In",
            "Inspection",
            "Awaiting Approval",
            "In Progress",
            "Quality Check",
            "Ready for Pickup",
            "Delivered",
          ].map((s) => (
            <span
              key={s}
              className={
                stages.indexOf(s) <= stages.indexOf(job.status) ? "reached" : ""
              }
            >
              <Check size={13} />
              {s}
            </span>
          ))}
        </div>
        <div className="detail-grid job-meta">
          <div>
            <small>Assigned technician</small>
            <strong>{job.technician}</strong>
          </div>
          <div>
            <small>Expected completion</small>
            <strong>{job.due}</strong>
          </div>
          <div>
            <small>Priority</small>
            <strong>{job.priority}</strong>
          </div>
          <div>
            <small>Plate</small>
            <strong>{job.plate}</strong>
          </div>
        </div>
        <div className="detail-tabs">
          {[
            "Overview",
            "Inspection",
            "Job Tasks",
            "Parts & Labor",
            "Estimate & Approval",
            "Customer Updates",
            "Activity",
            "Completion",
          ].map((t) => (
            <button
              className={tab === t ? "selected" : ""}
              key={t}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="detail-content">
          {tab === "Overview" ? (
            <>
              <h2>Customer complaint & requested work</h2>
              <p>
                {job.service}. Inspect the vehicle and advise on required
                repairs before starting work.
              </p>
              <div className="detail-grid">
                <div>
                  <small>Odometer · intake record</small>
                  <strong>{job.odometer ? `${job.odometer.toLocaleString()} km` : "42,000 km"}</strong>
                </div>
                <div>
                  <small>Fuel level</small>
                  <strong>{job.fuelLevel || "Half tank"}</strong>
                </div>
                <div>
                  <small>Vehicle condition</small>
                  <strong>Inspection pending</strong>
                </div>
                <div>
                  <small>Intake photographs</small>
                  <strong>No photographs attached</strong>
                </div>
              </div>
              <h3>Internal workshop notes</h3>
              <textarea
                value={job.internalNotes || ""}
                onChange={(e) => updateJob({ internalNotes: e.target.value })}
                placeholder="Internal notes are never shared with the customer."
              />
              <Button
                onClick={() =>
                  notify("Internal note saved.")
                }
              >
                Save note
              </Button>
            </>
          ) : tab === "Inspection" || tab === "Completion" ? (
            <>
              <h2>
                {tab === "Inspection"
                  ? "Vehicle inspection checklist"
                  : "Quality & handover checklist"}
              </h2>
              <p className="muted">
                Findings are recorded for workshop staff.
              </p>
              {(tab === "Inspection"
                ? [
                    "Engine oil level",
                    "Brake pads & discs",
                    "Tire condition & pressure",
                    "Battery & electrical",
                    "Suspension components",
                    "Exhaust & emissions",
                  ]
                : [
                    "Work items completed",
                    "Road test performed",
                    "Fluid caps secured",
                    "Interior cleaned",
                    "Wheels torqued",
                    "Old parts returned/disposed",
                  ]
              ).map((item) => (
                <label key={item} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={checks.includes(item)}
                    onChange={() => {
                      const updated = checks.includes(item)
                        ? checks.filter((c: string) => c !== item)
                        : [...checks, item]
                      updateJob({ [checkField]: updated })
                    }}
                  />
                  <span>{item}</span>
                </label>
              ))}
            </>
          ) : tab === "Job Tasks" ? (
            <>
              <h2>Assigned work</h2>
              <div className="task-line">
                <Wrench size={19} />
                <div>
                  <strong>{job.service}</strong>
                  <p>
                    {job.technician} · {job.priority} priority
                  </p>
                </div>
                <Badge>{job.status}</Badge>
              </div>
              <p className="muted">
                Task dependencies and time tracking require the task API.
              </p>
            </>
          ) : tab === "Activity" ? (
            <>
              <h2>Work-order activity</h2>
              <div className="activity-row">
                <span className="activity-dot orange" />
                <div>
                  <strong>Work order created</strong>
                  <p>Intake logged · Service advisor</p>
                </div>
              </div>
              <div className="activity-row">
                <span className="activity-dot blue" />
                <div>
                  <strong>Assigned to {job.technician}</strong>
                  <p>Active assignment · Dispatch</p>
                </div>
              </div>
            </>
          ) : (
            <div className="empty">
              <MessageSquare size={30} />
              <h3>No customer messages</h3>
              <p>
                No communication provider is connected. Internal notes remain
                private.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* EDIT MODAL */}
      {isEditing && (
        <Modal title={`Edit Work Order: ${job.id}`} onClose={() => setIsEditing(false)}>
          <form className="form" onSubmit={handleSaveEdit}>
            <p className="muted" style={{ marginTop: "-6px", marginBottom: "14px" }}>
              Update work order details, customer phone, technician, priority, and progress status.
            </p>

            <div className="form-grid">
              <label>
                Customer Name *
                <input
                  type="text"
                  required
                  value={editCustomer}
                  onChange={(e) => setEditCustomer(e.target.value)}
                />
              </label>
              <label>
                Phone Number (Digits only)
                <input
                  type="tel"
                  placeholder="03001234567"
                  value={editPhone}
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
                  onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            </div>

            <div className="form-grid">
              <label>
                Vehicle *
                <input
                  type="text"
                  required
                  value={editVehicle}
                  onChange={(e) => setEditVehicle(e.target.value)}
                />
              </label>
              <label>
                Registration Plate *
                <input
                  type="text"
                  required
                  value={editPlate}
                  onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
                />
              </label>
            </div>

            <div className="form-grid">
              <label>
                Requested Service *
                <input
                  type="text"
                  required
                  value={editService}
                  onChange={(e) => setEditService(e.target.value)}
                />
              </label>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                  Assigned Technician *
                </label>
                <AppSelect
                  options={technicianSelectOptions}
                  value={
                    editTechnician
                      ? { value: editTechnician, label: editTechnician }
                      : null
                  }
                  onChange={(opt: any) => {
                    setEditTechnician(opt?.value || "")
                  }}
                  isSearchable={true}
                  placeholder="Type or select technician..."
                />
              </div>
            </div>

            {isTechnician && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  background: "#fef3c7",
                  border: "1px solid #fde68a",
                  color: "#92400e",
                  fontSize: "12px",
                  margin: "8px 0",
                }}
              >
                <Info size={16} />
                <span>
                  <strong>Technician Notice:</strong> Your modifications will route to the{" "}
                  <strong>Service Advisor</strong> for authorization before taking effect.
                </span>
              </div>
            )}

            <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
              <label>
                Priority *
                <select value={editPriority} onChange={(e) => setEditPriority(e.target.value)}>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </label>
              <label>
                Promised Time *
                <input
                  type="text"
                  required
                  placeholder="05:00 PM"
                  value={editDue}
                  onChange={(e) => setEditDue(e.target.value)}
                />
              </label>
              <label>
                Status *
                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {stages.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label>
                Internal Notes
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </label>
            </div>

            <div className="form-actions">
              <Button type="button" onClick={() => setIsEditing(false)} disabled={isSaving}>
                <ArrowLeft size={14} />
                Back
              </Button>
              <Button variant="primary" type="submit" disabled={isSaving}>
                {isSaving
                  ? "Saving..."
                  : isTechnician
                    ? "Submit to Service Advisor"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* DELETE MODAL (Non-Technicians Only, Requires >= 10 chars reason) */}
      {isDeleting && !isTechnician && (
        <Modal
          title={`Delete Work Order: ${job.id}`}
          onClose={() => {
            setIsDeleting(false)
            setDeleteReason("")
          }}
        >
          <div className="form">
            <p style={{ color: "#374151", fontSize: "13px", lineHeight: "1.5" }}>
              Are you sure you want to permanently delete work order <strong>{job.id}</strong> for{" "}
              <strong>{job.customer}</strong> ({job.vehicle} · {job.plate})?
            </p>

            <div
              style={{
                fontSize: "12px",
                color: "#b91c1c",
                background: "#fef2f2",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "1px solid #fecaca",
                display: "flex",
                gap: "8px",
                alignItems: "center",
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>
                <strong>Audit Compliance:</strong> Deleting a work order requires an explanatory reason of at least{" "}
                <strong>10 characters</strong>. The reason and author will be permanently recorded in the{" "}
                <strong>Settings &gt; Deleted Work Orders</strong> audit trail.
              </span>
            </div>

            <div style={{ marginTop: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#1e293b", marginBottom: "4px" }}>
                Reason for Deletion * (minimum 10 characters)
              </label>
              <textarea
                rows={3}
                required
                placeholder="Explain why this work order is being removed (e.g. Customer cancelled appointment due to scheduling conflict; duplicate entry created in error)..."
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: deleteReason.trim().length >= 10 ? "1px solid #10b981" : "1px solid #cbd5e1",
                  fontSize: "12px",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "11px",
                  marginTop: "4px",
                  color: deleteReason.trim().length >= 10 ? "#059669" : "#dc2626",
                }}
              >
                <span>
                  {deleteReason.trim().length >= 10
                    ? "✓ Reason requirement met"
                    : `At least 10 characters required (${10 - deleteReason.trim().length} more needed)`}
                </span>
                <span>{deleteReason.trim().length} / 10 min chars</span>
              </div>
            </div>

            <div className="form-actions" style={{ marginTop: "16px" }}>
              <Button
                type="button"
                onClick={() => {
                  setIsDeleting(false)
                  setDeleteReason("")
                }}
              >
                <ArrowLeft size={14} />
                Cancel
              </Button>
              <Button
                variant="primary"
                type="button"
                style={{
                  background: deleteReason.trim().length < 10 ? "#9ca3af" : "#dc2626",
                  borderColor: deleteReason.trim().length < 10 ? "#9ca3af" : "#dc2626",
                  color: "#fff",
                  cursor: deleteReason.trim().length < 10 ? "not-allowed" : "pointer",
                }}
                disabled={deleteReason.trim().length < 10}
                onClick={handleDeleteConfirm}
              >
                Confirm & Record Deletion
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {showAuthModal && (
        <Modal title={`Authorize Repairs · ${job.id}`} onClose={() => setShowAuthModal(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault()
              setAuthSubmitting(true)
              try {
                const estList = await fetchBackendApi<{ items: any[] }>("estimates")
                const matchEst = (estList?.items || []).find(
                  (est) =>
                    est.workOrderRef === job.id ||
                    est.work_order_id === (job as any).dbId ||
                    est.workOrderId === (job as any).dbId,
                )
                if (matchEst) {
                  await fetchBackendApi(`estimates/${matchEst.id || matchEst.reference}/authorizations`, {
                    method: "POST",
                    body: JSON.stringify({
                      decision: authDecision,
                      authorizedBy: authBy.trim() || "Customer",
                      notes: authNotes.trim(),
                    }),
                  })
                } else if (authDecision === "approve") {
                  await fetchBackendApi(`work-orders/${(job as any).dbId || job.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({ status: "Ready to Start", notes: authNotes.trim() || undefined }),
                  })
                }
                if (authDecision === "approve") {
                  updateJob({ status: "Ready to Start" })
                  notify(`Customer authorization recorded. ${job.id} is now Ready to Start.`)
                } else {
                  notify(`Estimate declined for ${job.id}.`)
                }
                setShowAuthModal(false)
              } catch (err: any) {
                notify(err?.message || "Failed to record authorization.")
              } finally {
                setAuthSubmitting(false)
              }
            }}
          >
            <label>
              Customer Decision
              <select value={authDecision} onChange={(e) => setAuthDecision(e.target.value as "approve" | "decline")}>
                <option value="approve">Approve Repairs (Move to Ready to Start)</option>
                <option value="decline">Decline Estimate</option>
              </select>
            </label>
            <label>
              Authorized By
              <input value={authBy} onChange={(e) => setAuthBy(e.target.value)} required placeholder="e.g. Customer (Phone / In Person)" />
            </label>
            <label>
              Authorization Notes
              <textarea value={authNotes} onChange={(e) => setAuthNotes(e.target.value)} placeholder="Optional customer remarks..." />
            </label>
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setShowAuthModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={authSubmitting}>
                {authSubmitting ? "Recording..." : "Submit Authorization"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
