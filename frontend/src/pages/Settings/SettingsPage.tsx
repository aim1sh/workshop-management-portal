import { useEffect, useRef, useState } from "react"
import {
  ChevronRight,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Search,
  UserCheck,
  Calendar,
  Clock,
  Car,
} from "lucide-react"
import { Avatar, Button, PageHeading, CardHead, Badge } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

export type SettingsDrafts = Record<string, Record<string, string | boolean>>

interface SettingsProps {
  notify: (s: string) => void
  drafts: SettingsDrafts
  setDrafts: (drafts: SettingsDrafts) => void
}

interface DeletedWorkOrderRecord {
  id: string
  workOrderId?: string
  reference: string
  customer: string
  vehicle: string
  plate: string
  service: string
  technician: string
  amount: number
  status: string
  reason: string
  deletedBy: string
  deletedByRole: string
  deletedAt: string
}

const DEFAULT_DELETED_RECORDS: DeletedWorkOrderRecord[] = [
  {
    id: "del-init-1",
    workOrderId: "00000000-0000-0000-0000-000000000901",
    reference: "WO-2035",
    customer: "Kamran Siddiqui",
    vehicle: "2020 Honda Civic",
    plate: "LEE-20-4491",
    service: "AC Evaporator Replacement",
    technician: "Ali Raza",
    amount: 14500,
    status: "deleted",
    reason: "Customer decided to sell vehicle and cancelled repair booking prior to bay teardown.",
    deletedBy: "Hassan Ahmed",
    deletedByRole: "Workshop Owner",
    deletedAt: "2026-11-17T14:30:00+05:00",
  },
  {
    id: "del-init-2",
    workOrderId: "00000000-0000-0000-0000-000000000902",
    reference: "WO-2032",
    customer: "Zubair Hashmi",
    vehicle: "2018 Toyota Corolla",
    plate: "ICT-18-9102",
    service: "Brake Pad & Rotor Machining",
    technician: "Usman Tariq",
    amount: 8200,
    status: "deleted",
    reason: "Duplicate work order created inadvertently due to network timeout on floor tablet.",
    deletedBy: "Hamza Malik",
    deletedByRole: "Service Advisor",
    deletedAt: "2026-11-16T11:15:00+05:00",
  },
]

export function SettingsPage({ notify, drafts, setDrafts }: SettingsProps) {
  const [tab, setTab] = useState("Workshop profile")
  const formRef = useRef<HTMLFormElement>(null)

  // Deleted Work Orders state
  const [deletedRecords, setDeletedRecords] = useState<DeletedWorkOrderRecord[]>(DEFAULT_DELETED_RECORDS)
  const [deletedSearch, setDeletedSearch] = useState("")
  const [isLoadingDeleted, setIsLoadingDeleted] = useState(false)

  // Load persisted settings from PostgreSQL on mount
  useEffect(() => {
    fetchBackendApi<{ settings: SettingsDrafts }>("organization/settings")
      .then((res) => {
        if (res?.settings) {
          setDrafts({ ...drafts, ...res.settings })
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const controls =
      formRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        "input,select,textarea",
      )
    controls?.forEach((control, index) => {
      const value = drafts[tab]?.[String(index)]
      if (value === undefined) return
      if (control instanceof HTMLInputElement && control.type === "checkbox")
        control.checked = Boolean(value)
      else control.value = String(value)
    })
  }, [tab, drafts])

  // Fetch deleted history when tab is opened
  useEffect(() => {
    if (tab === "Deleted work orders") {
      setIsLoadingDeleted(true)
      fetchBackendApi<{ total: number; items: DeletedWorkOrderRecord[] }>("work-orders/deleted-history")
        .then((res) => {
          if (res?.items && Array.isArray(res.items) && res.items.length > 0) {
            setDeletedRecords(res.items)
          }
        })
        .catch(() => {
          // Keep existing or default records on fallback
        })
        .finally(() => {
          setIsLoadingDeleted(false)
        })
    }
  }, [tab])

  const filteredDeletedRecords = deletedRecords.filter((rec) => {
    const q = deletedSearch.toLowerCase()
    return (
      rec.reference.toLowerCase().includes(q) ||
      rec.customer.toLowerCase().includes(q) ||
      rec.vehicle.toLowerCase().includes(q) ||
      rec.plate.toLowerCase().includes(q) ||
      rec.reason.toLowerCase().includes(q) ||
      rec.deletedBy.toLowerCase().includes(q)
    )
  })

  return (
    <>
      <PageHeading
        title="Settings"
        description="Make PitPerks work the way your workshop does."
      />
      <div className="settings-layout">
        <div className="card settings-nav">
          {[
            "Workshop profile",
            "Business hours",
            "Booking rules",
            "Currency & taxes",
            "Notifications",
            "Deleted work orders",
            "Account & security",
          ].map((t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => setTab(t)}
            >
              {t}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
        <div className="card">
          <CardHead title={tab} />

          {tab === "Deleted work orders" ? (
            /* DELETED WORK ORDERS AUDIT TRAIL PANEL */
            <div style={{ padding: "8px 0" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "12px 14px",
                  borderRadius: "8px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#991b1b",
                  marginBottom: "16px",
                  fontSize: "12px",
                }}
              >
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Compliance Audit Log:</strong> Under dealership segregation of duties, technicians are{" "}
                  <strong>strictly forbidden</strong> from deleting work orders. Authorized deletions require a mandatory{" "}
                  <strong>minimum 10-character business justification</strong>, logged permanently with author details below.
                </span>
              </div>

              {/* Search filter bar */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginBottom: "14px",
                }}
              >
                <div
                  style={{
                    position: "relative",
                    flex: 1,
                    maxWidth: "340px",
                  }}
                >
                  <Search
                    size={15}
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#9ca3af",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search by order #, vehicle, customer, or reason..."
                    value={deletedSearch}
                    onChange={(e) => setDeletedSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 10px 8px 32px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      fontSize: "12px",
                    }}
                  />
                </div>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  {filteredDeletedRecords.length} recorded deletions
                </span>
              </div>

              {/* Table of deleted records */}
              <div className="table-scroll" style={{ border: "1px solid #e2e8f0", borderRadius: "8px" }}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: "110px" }}>Work Order</th>
                      <th style={{ width: "190px" }}>Vehicle & Customer</th>
                      <th>Mandatory Deletion Reason (&ge; 10 chars)</th>
                      <th style={{ width: "160px" }}>Authorized By</th>
                      <th style={{ width: "140px" }}>Deleted At</th>
                      <th style={{ width: "80px" }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDeletedRecords.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong style={{ color: "#b91c1c" }}>{r.reference}</strong>
                          <div style={{ fontSize: "10px", color: "#94a3b8" }}>
                            {r.service || "Diagnostic & Repair"}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: "#1e293b" }}>{r.vehicle}</div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            {r.customer} · <span style={{ textTransform: "uppercase" }}>{r.plate}</span>
                          </div>
                        </td>
                        <td>
                          <div
                            style={{
                              background: "#fff1f2",
                              border: "1px solid #ffe4e6",
                              padding: "6px 10px",
                              borderRadius: "6px",
                              color: "#881337",
                              fontSize: "11px",
                              lineHeight: "1.4",
                            }}
                          >
                            &ldquo;{r.reason}&rdquo;
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <UserCheck size={14} style={{ color: "#475569" }} />
                            <div>
                              <div style={{ fontWeight: 600, fontSize: "12px", color: "#0f172a" }}>
                                {r.deletedBy}
                              </div>
                              <div style={{ fontSize: "10px", color: "#64748b" }}>
                                {r.deletedByRole}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "11px", color: "#475569" }}>
                            <Clock size={12} style={{ color: "#94a3b8" }} />
                            {new Date(r.deletedAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}{" "}
                            {new Date(r.deletedAt).toLocaleTimeString("en-US", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: "12px",
                              background: "#fee2e2",
                              color: "#991b1b",
                              fontSize: "11px",
                              fontWeight: 700,
                            }}
                          >
                            Deleted
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filteredDeletedRecords.length && (
                  <div className="empty" style={{ padding: "32px", textAlign: "center" }}>
                    <Trash2 size={32} style={{ color: "#cbd5e1", margin: "0 auto 8px" }} />
                    <p style={{ margin: 0, fontWeight: 600, color: "#64748b" }}>
                      No deleted work orders match your search.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form
              ref={formRef}
              key={tab}
              className="form"
              onChange={() => {
                const values: Record<string, string | boolean> = {}
                formRef.current
                  ?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                    "input,select,textarea",
                  )
                  .forEach((control, index) => {
                    values[String(index)] =
                      control instanceof HTMLInputElement &&
                      control.type === "checkbox"
                        ? control.checked
                        : control.value
                  })
                setDrafts({ ...drafts, [tab]: values })
              }}
              onSubmit={async (e) => {
                e.preventDefault()
                const values: Record<string, string | boolean> = {}
                formRef.current
                  ?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                    "input,select,textarea",
                  )
                  .forEach((control, index) => {
                    values[String(index)] =
                      control instanceof HTMLInputElement &&
                      control.type === "checkbox"
                        ? control.checked
                        : control.value
                  })
                setDrafts({ ...drafts, [tab]: values })
                try {
                  const res = await fetchBackendApi<{ message?: string }>("organization/settings", {
                    method: "PATCH",
                    body: JSON.stringify({ tab, values }),
                  })
                  notify(res?.message || `${tab} saved to PostgreSQL.`)
                } catch (err: any) {
                  notify(err?.message || "Failed to persist settings.")
                }
              }}
            >
              {tab === "Workshop profile" ? (
                <>
                  <label>
                    Workshop name
                    <input defaultValue="AutoCare Workshop" required />
                  </label>
                  <div className="form-grid">
                    <label>
                      Phone
                      <input defaultValue="042 35761234" required />
                    </label>
                    <label>
                      Email
                      <input
                        type="email"
                        defaultValue="hello@autocare.example"
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Address
                    <input defaultValue="24 Main Boulevard, Gulberg III, Lahore" />
                  </label>
                  <label>
                    Workshop description
                    <textarea defaultValue="Your trusted neighborhood workshop for maintenance, diagnostics and repairs." />
                  </label>
                  <div className="warning-box">
                    <ShieldCheck size={18} />
                    Verification status is managed by PitPerks and cannot be
                    edited here.
                  </div>
                </>
              ) : tab === "Currency & taxes" ? (
                <>
                  <label>
                    Currency
                    <select>
                      <option>PKR · Pakistani Rupee</option>
                      <option>USD · US Dollar</option>
                    </select>
                  </label>
                  <label>
                    Timezone
                    <select>
                      <option>Asia/Karachi</option>
                      <option>UTC</option>
                    </select>
                  </label>
                  <label>
                    Tax label
                    <input placeholder="Configure your applicable tax" />
                  </label>
                  <label>
                    Tax rate (%)
                    <input type="number" min="0" max="100" defaultValue="0" />
                  </label>
                  <p className="muted">
                    Taxes must be configured for your business; no statutory rate
                    is assumed.
                  </p>
                </>
              ) : tab === "Business hours" ? (
                <>
                  {[
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                  ].map((d) => (
                    <div className="hours-row" key={d}>
                      <strong>{d}</strong>
                      <input
                        aria-label={`${d} opening time`}
                        type="time"
                        defaultValue="09:00"
                      />
                      <span>to</span>
                      <input
                        aria-label={`${d} closing time`}
                        type="time"
                        defaultValue="18:00"
                      />
                    </div>
                  ))}
                  <p className="muted">Sunday closed · Asia/Karachi</p>
                </>
              ) : tab === "Booking rules" ? (
                <>
                  <label>
                    Minimum advance notice
                    <select>
                      <option>2 hours</option>
                      <option>4 hours</option>
                      <option>1 day</option>
                    </select>
                  </label>
                  <label>
                    Default estimate validity (days)
                    <input type="number" min="1" defaultValue="7" />
                  </label>
                  <label className="check-row">
                    <input type="checkbox" defaultChecked />
                    Require manual booking confirmation
                  </label>
                </>
              ) : tab === "Notifications" ? (
                <>
                  {[
                    "New booking requests",
                    "Estimate approval updates",
                    "Low-stock alerts",
                    "Overdue work orders",
                  ].map((n) => (
                    <label className="check-row" key={n}>
                      <input type="checkbox" defaultChecked />
                      {n}
                    </label>
                  ))}
                  <p className="muted">
                    In-app only. Email, SMS and WhatsApp providers are not configured.
                  </p>
                </>
              ) : (
                <>
                  <div className="account-profile">
                    <Avatar name="Hassan Ahmed" />
                    <div>
                      <h3>Hassan Ahmed</h3>
                      <p>Workshop owner</p>
                    </div>
                  </div>
                  <div className="warning-box">
                    <ShieldCheck size={18} />
                    Authentication, password changes, active sessions and
                    revocation are managed through PitPerks identity.
                  </div>
                </>
              )}
              {tab !== "Account & security" && (
                <Button variant="primary" type="submit">
                  Save settings
                </Button>
              )}
            </form>
          )}
        </div>
      </div>
    </>
  )
}

export default SettingsPage
