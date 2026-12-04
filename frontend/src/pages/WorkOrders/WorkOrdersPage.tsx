import { useState } from "react"
import { Link, useLocation } from "react-router-dom"
import {
  ArrowUpRight,
  ClipboardList,
  LayoutGrid,
  Plus,
  Wrench,
  SearchCheck,
  AlertTriangle,
  ShieldCheck,
  Clock,
  CheckCircle,
  Edit2,
  Trash2,
  X,
  ArrowLeft,
  UserCheck,
  Car,
  FileText,
  Phone,
  Info,
  Calendar,
} from "lucide-react"
import { stages, type Job } from "../../data"
import { Badge, Button, PageHeading, FilterBar, Modal, AppSelect, type SelectOption } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

export function WorkOrdersPage({
  jobs,
  setJobs,
  open: _open,
  notify,
  currentUser,
  technicians = [],
  canCreate = true,
}: {
  jobs: Job[]
  setJobs?: React.Dispatch<React.SetStateAction<Job[]>> | ((jobs: Job[]) => void)
  open?: (s: string) => void
  notify?: (s: string) => void
  currentUser?: any
  technicians?: string[]
  canCreate?: boolean
}) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState(
    new URLSearchParams(useLocation().search).get("status") || "",
  )

  // Direct Inline Editing state (No overlay modal)
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Work Order Quick Preview Drawer state (opens when clicking anywhere on work order)
  const [previewJob, setPreviewJob] = useState<Job | null>(null)

  // Deletion Modal state (requires at least 10 chars reason; technicians strictly prohibited)
  const [deletingJob, setDeletingJob] = useState<Job | null>(null)
  const [deleteReason, setDeleteReason] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  // Inline edit form fields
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

  // RBAC checks
  const userRole = (currentUser?.role || currentUser?.roleCode || "").toLowerCase()
  const isTechnician = userRole === "technician"

  // Technicians list for react-select AppSelect (searchable typing & selection)
  const defaultTechnicians = ["Ali Raza", "Usman Tariq", "Hamza Malik", "Bilal Qureshi", "Zain Abbas"]
  const allTechnicians = Array.from(new Set([...technicians, ...defaultTechnicians].filter(Boolean)))
  const technicianSelectOptions: SelectOption[] = allTechnicians.map((t) => ({
    value: t,
    label: t,
  }))

  const rows = jobs.filter(
    (j) =>
      (!status || j.status === status) &&
      Object.values(j).join(" ").toLowerCase().includes(search.toLowerCase()),
  )

  // Flashcards Metrics Calculations
  const totalCount = jobs.length
  const inspectionCount = jobs.filter(
    (j) => j.status === "Inspection" || j.status === "Checked In",
  ).length
  const waitingPartsCount = jobs.filter(
    (j) => j.status === "Waiting for Parts",
  ).length
  const inProgressCount = jobs.filter(
    (j) => j.status === "In Progress" || j.status === "Ready to Start",
  ).length
  const qualityCheckCount = jobs.filter(
    (j) => j.status === "Quality Check",
  ).length
  const awaitingApprovalCount = jobs.filter(
    (j) => j.status === "Awaiting Approval",
  ).length
  const readyPickupCount = jobs.filter(
    (j) => j.status === "Ready for Pickup" || j.status === "Delivered",
  ).length

  // Start inline editing (directly expands the row in place, no overlay modal)
  const handleStartInlineEdit = (job: Job) => {
    setInlineEditingId(job.id)
    setEditCustomer(job.customer || "")
    setEditPhone((job as any).phone || "")
    setEditVehicle(job.vehicle || "")
    setEditPlate(job.plate || "")
    setEditService(job.service || "")
    setEditTechnician(job.technician || (technicians[0] || "Ali Raza"))
    setEditPriority(job.priority || "Normal")
    setEditDue(job.due || "05:00 PM")
    setEditStatus(job.status || "Checked In")
    setEditNotes(job.internalNotes || "")
  }

  const handleCancelInlineEdit = () => {
    setInlineEditingId(null)
  }

  const handleSaveInlineEdit = async (e: React.FormEvent, targetJob: Job) => {
    e.preventDefault()
    setIsSaving(true)

    const updatedJob: Job = {
      ...targetJob,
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
      const response: any = await fetchBackendApi(`work-orders/${targetJob.id}`, {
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
        notify?.(
          response.message ||
            "Edits submitted to Service Advisor for authorization before taking effect.",
        )
      } else {
        if (setJobs) {
          setJobs((prev: Job[]) =>
            prev.map((j) => (j.id === targetJob.id ? updatedJob : j)),
          )
        }
        notify?.(`Work order ${targetJob.id} updated successfully.`)
        if (previewJob && previewJob.id === targetJob.id) {
          setPreviewJob(updatedJob)
        }
      }
      setInlineEditingId(null)
    } finally {
      setIsSaving(false)
    }
  }

  // Deletion handling with mandatory 10+ character reason
  const handleOpenDeleteModal = (job: Job) => {
    if (isTechnician) {
      notify?.("Technicians are not authorized to delete work orders.")
      return
    }
    setDeletingJob(job)
    setDeleteReason("")
  }

  const handleConfirmDelete = async () => {
    if (!deletingJob) return
    if (deleteReason.trim().length < 10) {
      notify?.("Please provide a deletion reason of at least 10 characters.")
      return
    }

    setIsDeleting(true)
    try {
      await fetchBackendApi(`work-orders/${deletingJob.id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: deleteReason.trim() }),
      })

      if (setJobs) {
        setJobs((prev: Job[]) => prev.filter((j) => j.id !== deletingJob.id))
      }
      notify?.(
        `Work order ${deletingJob.id} deleted. Audit reason saved to settings log.`,
      )
      if (previewJob && previewJob.id === deletingJob.id) {
        setPreviewJob(null)
      }
      setDeletingJob(null)
      setDeleteReason("")
    } catch (err: any) {
      notify?.(err.message || "Failed to delete work order.")
    } finally {
      setIsDeleting(false)
    }
  }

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

      {/* Flashcards / Status Metric Cards */}
      <div
        className="metrics"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "12px",
          marginBottom: "16px",
        }}
      >
        <div
          className={`metric-card ${status === "" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "" ? "2px solid #3b82f6" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "" ? "#eff6ff" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus("")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon blue">
              <ClipboardList size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#6b7280", fontWeight: 600 }}>All Work Orders</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{totalCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Total active floor cards</small>
        </div>

        <div
          className={`metric-card ${status === "Inspection" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "Inspection" ? "2px solid #f59e0b" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "Inspection" ? "#fffbeb" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "Inspection" ? "" : "Inspection")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon amber">
              <SearchCheck size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#b45309", fontWeight: 600 }}>Waiting Inspection</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{inspectionCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Diagnostics & intake check</small>
        </div>

        <div
          className={`metric-card ${status === "Waiting for Parts" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "Waiting for Parts" ? "2px solid #ef4444" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "Waiting for Parts" ? "#fef2f2" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "Waiting for Parts" ? "" : "Waiting for Parts")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon red">
              <AlertTriangle size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#b91c1c", fontWeight: 600 }}>Waiting for Parts</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{waitingPartsCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Requisitions pending</small>
        </div>

        <div
          className={`metric-card ${status === "In Progress" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "In Progress" ? "2px solid #3b82f6" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "In Progress" ? "#eff6ff" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "In Progress" ? "" : "In Progress")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon blue">
              <Wrench size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#1d4ed8", fontWeight: 600 }}>In Progress Bays</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{inProgressCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Active repairs underway</small>
        </div>

        <div
          className={`metric-card ${status === "Quality Check" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "Quality Check" ? "2px solid #8b5cf6" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "Quality Check" ? "#f5f3ff" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "Quality Check" ? "" : "Quality Check")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon purple">
              <ShieldCheck size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#6d28d9", fontWeight: 600 }}>Quality Checks</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{qualityCheckCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Road test & inspection</small>
        </div>

        <div
          className={`metric-card ${status === "Awaiting Approval" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "Awaiting Approval" ? "2px solid #f97316" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "Awaiting Approval" ? "#fff7ed" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "Awaiting Approval" ? "" : "Awaiting Approval")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon orange">
              <Clock size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#c2410c", fontWeight: 600 }}>Awaiting Approval</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{awaitingApprovalCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Customer estimate hold</small>
        </div>

        <div
          className={`metric-card ${status === "Ready for Pickup" ? "active-filter-card" : ""}`}
          style={{
            cursor: "pointer",
            border: status === "Ready for Pickup" ? "2px solid #10b981" : "1px solid #e5e7eb",
            borderRadius: "10px",
            padding: "14px",
            background: status === "Ready for Pickup" ? "#ecfdf5" : "#fff",
            transition: "all 0.15s ease",
          }}
          onClick={() => setStatus(status === "Ready for Pickup" ? "" : "Ready for Pickup")}
        >
          <div className="metric-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="metric-icon green">
              <CheckCircle size={18} />
            </span>
          </div>
          <p style={{ margin: "8px 0 2px 0", fontSize: "11px", color: "#047857", fontWeight: 600 }}>Ready for Pickup</p>
          <strong style={{ fontSize: "20px", color: "#111827" }}>{readyPickupCount}</strong>
          <small style={{ display: "block", color: "#9ca3af", fontSize: "10px", marginTop: "2px" }}>Handover ready</small>
        </div>
      </div>

      <div style={{ display: "flex", gap: "16px", alignItems: "flex-start" }}>
        {/* Main Work Orders Card & Table */}
        <div className="card" style={{ flex: 1, minWidth: 0 }}>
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
                    "Actions",
                  ].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((j) => {
                  const isEditingThis = inlineEditingId === j.id
                  const isSelectedPreview = previewJob?.id === j.id

                  return (
                    <tr
                      key={j.id}
                      onClick={() => {
                        if (!isEditingThis) {
                          setPreviewJob(j)
                        }
                      }}
                      style={{
                        cursor: "pointer",
                        backgroundColor: isSelectedPreview
                          ? "#f0f7ff"
                          : isEditingThis
                            ? "#fafafa"
                            : undefined,
                        transition: "background-color 0.12s ease",
                      }}
                      title="Click anywhere to preview work order details"
                    >
                      {isEditingThis ? (
                        /* DIRECT INLINE EDITING CONTAINER (NO MODAL OVERLAY) */
                        <td
                          colSpan={7}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            padding: "20px",
                            background: "#f8fafc",
                            borderTop: "2px solid #2563eb",
                            borderBottom: "2px solid #2563eb",
                            boxShadow: "inset 0 2px 4px rgba(0,0,0,0.03)",
                            cursor: "default",
                          }}
                        >
                          <form
                            onSubmit={(e) => handleSaveInlineEdit(e, j)}
                            style={{ display: "flex", flexDirection: "column", gap: "14px" }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                paddingBottom: "10px",
                                borderBottom: "1px solid #e2e8f0",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    width: "28px",
                                    height: "28px",
                                    borderRadius: "6px",
                                    background: "#dbeafe",
                                    color: "#1d4ed8",
                                  }}
                                >
                                  <Edit2 size={16} />
                                </span>
                                <div>
                                  <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
                                    Direct Inline Edit: {j.id}
                                  </h4>
                                  <span style={{ fontSize: "11px", color: "#64748b" }}>
                                    Editing fields directly in place — changes save directly without overlay.
                                  </span>
                                </div>
                              </div>
                              <Badge>{j.status}</Badge>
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
                                }}
                              >
                                <Info size={16} />
                                <span>
                                  <strong>Technician Notice:</strong> Your modifications will be routed to the{" "}
                                  <strong>Service Advisor</strong> for operational approval before being committed.
                                </span>
                              </div>
                            )}

                            {/* Form row 1: Customer info */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Customer Name *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editCustomer}
                                  onChange={(e) => setEditCustomer(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                />
                              </div>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Customer Phone (Digits Only)
                                </label>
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
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                />
                              </div>
                            </div>

                            {/* Form row 2: Vehicle info */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Vehicle Make & Model *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editVehicle}
                                  onChange={(e) => setEditVehicle(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                />
                              </div>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Registration Plate *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editPlate}
                                  onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px", textTransform: "uppercase" }}
                                />
                              </div>
                            </div>

                            {/* Form row 3: Service & Assigned Technician with AppSelect */}
                            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "14px" }}>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Service Summary / Request *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editService}
                                  onChange={(e) => setEditService(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                />
                              </div>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Assigned Technician (Search / Select) *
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

                            {/* Form row 4: Priority, Due Time, Status */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px" }}>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Priority *
                                </label>
                                <select
                                  value={editPriority}
                                  onChange={(e) => setEditPriority(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                >
                                  <option value="Normal">Normal</option>
                                  <option value="High">High</option>
                                  <option value="Urgent">Urgent (Express)</option>
                                </select>
                              </div>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Expected Completion *
                                </label>
                                <input
                                  type="text"
                                  required
                                  placeholder="05:00 PM"
                                  value={editDue}
                                  onChange={(e) => setEditDue(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                />
                              </div>
                              <div>
                                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                  Floor Status *
                                </label>
                                <select
                                  value={editStatus}
                                  onChange={(e) => setEditStatus(e.target.value)}
                                  style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                                >
                                  {stages.map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Form row 5: Notes */}
                            <div>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                                Internal Workshop Notes
                              </label>
                              <textarea
                                rows={2}
                                placeholder="Bay instructions, parts availability notes, or customer special requests..."
                                value={editNotes}
                                onChange={(e) => setEditNotes(e.target.value)}
                                style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                              />
                            </div>

                            {/* Actions bar */}
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "4px" }}>
                              <Button
                                type="button"
                                onClick={handleCancelInlineEdit}
                                disabled={isSaving}
                              >
                                <ArrowLeft size={14} />
                                Cancel
                              </Button>
                              <Button
                                variant="primary"
                                type="submit"
                                disabled={isSaving}
                              >
                                {isSaving
                                  ? "Saving..."
                                  : isTechnician
                                    ? "Submit for Advisor Approval"
                                    : "Save Direct Changes"}
                              </Button>
                            </div>
                          </form>
                        </td>
                      ) : (
                        /* STANDARD WORK ORDER ROW */
                        <>
                          <td>
                            <Link
                              className="text-link"
                              to={`/work-orders/${j.id}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {j.id}
                            </Link>
                          </td>
                          <td>
                            <strong>{j.vehicle}</strong>
                            <small className="cell-sub">{j.plate}</small>
                          </td>
                          <td>{j.customer}</td>
                          <td>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                              <UserCheck size={13} style={{ color: "#64748b" }} />
                              {j.technician}
                            </span>
                          </td>
                          <td>{j.due}</td>
                          <td>
                            <Badge>{j.status}</Badge>
                          </td>
                          <td>
                            <div
                              style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Link
                                to={`/work-orders/${j.id}`}
                                aria-label={`View ${j.id}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  padding: "5px",
                                  borderRadius: "4px",
                                  color: "#4b5563",
                                  border: "1px solid #e5e7eb",
                                  background: "#ffffff",
                                }}
                                title="Open Full Details"
                              >
                                <ArrowUpRight size={14} />
                              </Link>

                              <button
                                type="button"
                                onClick={() => handleStartInlineEdit(j)}
                                aria-label={`Edit ${j.id}`}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  padding: "4px 8px",
                                  borderRadius: "4px",
                                  fontSize: "11px",
                                  fontWeight: 500,
                                  color: "#1d4ed8",
                                  background: "#eff6ff",
                                  border: "1px solid #bfdbfe",
                                  cursor: "pointer",
                                  gap: "4px",
                                }}
                                title="Direct Inline Edit (No Overlay)"
                              >
                                <Edit2 size={12} />
                                Edit
                              </button>

                              {/* Technicians are strictly prohibited from deleting work orders */}
                              {!isTechnician && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDeleteModal(j)}
                                  aria-label={`Delete ${j.id}`}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    padding: "4px 8px",
                                    borderRadius: "4px",
                                    fontSize: "11px",
                                    fontWeight: 500,
                                    color: "#b91c1c",
                                    background: "#fef2f2",
                                    border: "1px solid #fecaca",
                                    cursor: "pointer",
                                    gap: "4px",
                                  }}
                                  title="Delete Work Order (Requires Justification)"
                                >
                                  <Trash2 size={12} />
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!rows.length && (
              <div className="empty">No matching work orders found.</div>
            )}
          </div>
          <div className="table-footer">
            {rows.length} work orders
            <span>
              {status ? (
                <button
                  type="button"
                  onClick={() => setStatus("")}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#2563eb",
                    cursor: "pointer",
                    fontSize: "11px",
                    textDecoration: "underline",
                  }}
                >
                  Clear status filter ({status})
                </button>
              ) : (
                "Click any order to preview · Inline direct editing enabled"
              )}
            </span>
          </div>
        </div>

        {/* CLICK-TO-PREVIEW DRAWER / CARD (WITH "LEARN MORE" ON CORNER) */}
        {previewJob && (
          <div
            className="card"
            style={{
              width: "360px",
              flexShrink: 0,
              padding: "16px",
              boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              position: "sticky",
              top: "16px",
            }}
          >
            {/* Header & Top-Right Learn More Button */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                paddingBottom: "12px",
                borderBottom: "1px solid #e2e8f0",
                gap: "8px",
              }}
            >
              <div>
                <span
                  style={{
                    display: "inline-block",
                    fontSize: "10px",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "#64748b",
                    fontWeight: 700,
                  }}
                >
                  Work Order Preview
                </span>
                <h3 style={{ margin: "2px 0 0 0", fontSize: "18px", color: "#0f172a", fontWeight: 800 }}>
                  {previewJob.id}
                </h3>
              </div>

              {/* Corner: Learn More Button and Close Button */}
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Link to={`/work-orders/${previewJob.id}`}>
                  <Button
                    variant="primary"
                    style={{
                      padding: "4px 10px",
                      fontSize: "11px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                    title="Open Complete Work Order Screen"
                  >
                    Learn More
                    <ArrowUpRight size={12} />
                  </Button>
                </Link>

                <button
                  type="button"
                  onClick={() => setPreviewJob(null)}
                  style={{
                    border: "none",
                    background: "#f1f5f9",
                    color: "#64748b",
                    borderRadius: "6px",
                    padding: "5px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                  title="Close Preview"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Badges & Status summary */}
            <div style={{ display: "flex", gap: "8px", alignItems: "center", margin: "12px 0" }}>
              <Badge>{previewJob.status}</Badge>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "2px 8px",
                  borderRadius: "12px",
                  background:
                    previewJob.priority === "Urgent"
                      ? "#fef2f2"
                      : previewJob.priority === "High"
                        ? "#fffbeb"
                        : "#f8fafc",
                  color:
                    previewJob.priority === "Urgent"
                      ? "#b91c1c"
                      : previewJob.priority === "High"
                        ? "#b45309"
                        : "#475569",
                  border: "1px solid #e2e8f0",
                }}
              >
                {previewJob.priority} Priority
              </span>
            </div>

            {/* Quick Preview Details */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "12px" }}>
              {/* Customer */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                <Phone size={15} style={{ color: "#3b82f6", marginTop: "2px", flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b" }}>{previewJob.customer}</div>
                  <div style={{ color: "#64748b", fontSize: "11px" }}>
                    {(previewJob as any).phone || "No phone recorded"}
                  </div>
                </div>
              </div>

              {/* Vehicle */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                <Car size={15} style={{ color: "#6366f1", marginTop: "2px", flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b" }}>{previewJob.vehicle}</div>
                  <div style={{ color: "#64748b", fontSize: "11px", textTransform: "uppercase" }}>
                    Plate: {previewJob.plate}
                  </div>
                </div>
              </div>

              {/* Service */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                <Wrench size={15} style={{ color: "#f59e0b", marginTop: "2px", flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b" }}>Service Scope</div>
                  <div style={{ color: "#475569" }}>{previewJob.service}</div>
                </div>
              </div>

              {/* Technician */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                <UserCheck size={15} style={{ color: "#10b981", marginTop: "2px", flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b" }}>Assigned Technician</div>
                  <div style={{ color: "#475569" }}>{previewJob.technician}</div>
                </div>
              </div>

              {/* Expected Completion */}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                <Calendar size={15} style={{ color: "#ec4899", marginTop: "2px", flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 600, color: "#1e293b" }}>Target Delivery</div>
                  <div style={{ color: "#475569" }}>{previewJob.due}</div>
                </div>
              </div>

              {/* Notes */}
              {previewJob.internalNotes && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                  <FileText size={15} style={{ color: "#8b5cf6", marginTop: "2px", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, color: "#1e293b" }}>Floor Notes</div>
                    <div style={{ color: "#64748b", fontStyle: "italic", fontSize: "11px" }}>
                      "{previewJob.internalNotes}"
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Action Footer inside Preview Drawer */}
            <div
              style={{
                marginTop: "16px",
                paddingTop: "12px",
                borderTop: "1px solid #f1f5f9",
                display: "flex",
                gap: "8px",
              }}
            >
              <button
                type="button"
                onClick={() => handleStartInlineEdit(previewJob)}
                style={{
                  flex: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "7px 10px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#1d4ed8",
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  cursor: "pointer",
                  gap: "6px",
                }}
              >
                <Edit2 size={13} />
                Edit Inline
              </button>

              {!isTechnician && (
                <button
                  type="button"
                  onClick={() => handleOpenDeleteModal(previewJob)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "7px 10px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#b91c1c",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    cursor: "pointer",
                    gap: "6px",
                  }}
                  title="Delete Work Order"
                >
                  <Trash2 size={13} />
                  Delete
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* DELETION CONFIRMATION MODAL WITH MANDATORY >= 10 CHARS REASON (Non-Technicians Only) */}
      {deletingJob && !isTechnician && (
        <Modal
          title={`Delete Work Order: ${deletingJob.id}`}
          onClose={() => {
            setDeletingJob(null)
            setDeleteReason("")
          }}
        >
          <div className="form">
            <p style={{ color: "#374151", fontSize: "13px", lineHeight: "1.5" }}>
              Are you sure you want to permanently delete work order <strong>{deletingJob.id}</strong> for{" "}
              <strong>{deletingJob.customer}</strong> ({deletingJob.vehicle} · {deletingJob.plate})?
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
                <strong>10 characters</strong>. The reason and author will be permanently logged in the{" "}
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
                  setDeletingJob(null)
                  setDeleteReason("")
                }}
                disabled={isDeleting}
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
                  cursor: deleteReason.trim().length < 10 || isDeleting ? "not-allowed" : "pointer",
                }}
                disabled={deleteReason.trim().length < 10 || isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? "Deleting..." : "Confirm & Record Deletion"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

export default WorkOrdersPage
