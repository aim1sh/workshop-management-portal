import { useEffect, useState } from "react"
import {
  Users,
  UserPlus,
  Shield,
  Search,
  Check,
  X,
  Lock,
  Building2,
  Mail,
  Phone,
  Power,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react"
import { Badge, Button, Modal, PageHeading, Avatar } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface RolePermission {
  resource: string
  can_view: boolean
  can_create: boolean
  can_edit: boolean
  can_approve: boolean
  can_export: boolean
  can_reverse: boolean
  can_delete: boolean
}

interface RoleItem {
  id: string
  name: string
  code: string
  department_code?: string
  description?: string
  permissions: RolePermission[]
}

interface EmployeeItem {
  id: string
  full_name: string
  email: string
  phone?: string
  is_active: boolean
  role: string
  role_code?: string
  role_name?: string
  department_code?: string
  last_login_at?: string
}

export function EmployeesAdminPage({ notify }: { notify: (msg: string) => void }) {
  const [employees, setEmployees] = useState<EmployeeItem[]>([])
  const [roles, setRoles] = useState<RoleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [selectedDept, setSelectedDept] = useState("ALL")

  // Modals
  const [showAddModal, setShowAddModal] = useState(false)
  const [showPermsModal, setShowPermsModal] = useState(false)
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeItem | null>(null)

  // Add Employee Form State
  const [newFullName, setNewFullName] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [newPhone, setNewPhone] = useState("")
  const [newPassword, setNewPassword] = useState("DevPass@2026!")
  const [newDepartment, setNewDepartment] = useState("DEP-MEC")
  const [newRoleId, setNewRoleId] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  const loadData = async () => {
    try {
      setLoading(true)
      const [usersRes, rolesRes] = await Promise.all([
        fetchBackendApi("/admin/users"),
        fetchBackendApi("/admin/roles"),
      ])
      if (usersRes.ok) {
        const uData = await usersRes.json()
        setEmployees(uData.users || [])
      }
      if (rolesRes.ok) {
        const rData = await rolesRes.json()
        setRoles(rData.roles || [])
        if (rData.roles?.length > 0 && !newRoleId) {
          setNewRoleId(rData.roles[0].id)
        }
      }
    } catch (err: any) {
      console.error("Failed to load employees:", err)
      notify("Failed to connect to administration server.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setErrorMessage("")
    try {
      const selectedRole = roles.find((r) => r.id === newRoleId)
      const res = await fetchBackendApi("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: newFullName,
          email: newEmail,
          phone: newPhone,
          password: newPassword,
          departmentCode: newDepartment,
          roleId: newRoleId,
          role: selectedRole?.code || "technician",
        }),
      })

      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || "Failed to create employee")
      }

      notify(`Employee account created for ${newFullName}.`)
      setShowAddModal(false)
      setNewFullName("")
      setNewEmail("")
      setNewPhone("")
      await loadData()
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleActive = async (emp: EmployeeItem) => {
    const nextState = !emp.is_active
    const confirmMsg = nextState
      ? `Re-activate ${emp.full_name}?`
      : `Deactivate ${emp.full_name}? Active login sessions will be immediately terminated.`
    if (!window.confirm(confirmMsg)) return

    try {
      const res = await fetchBackendApi(`/admin/users/${emp.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: nextState }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to update status")
      }
      notify(`Staff member ${emp.full_name} is now ${nextState ? "Active" : "Deactivated"}.`)
      await loadData()
    } catch (err: any) {
      notify(`Action failed: ${err.message}`)
    }
  }

  const filteredEmployees = employees.filter((emp) => {
    const matchesSearch =
      emp.full_name.toLowerCase().includes(search.toLowerCase()) ||
      emp.email.toLowerCase().includes(search.toLowerCase()) ||
      (emp.phone && emp.phone.includes(search))
    const matchesDept =
      selectedDept === "ALL" || emp.department_code === selectedDept
    return matchesSearch && matchesDept
  })

  const departments = [
    { code: "ALL", name: "All Departments" },
    { code: "DEP-SLS", name: "Vehicle Sales (DEP-SLS)" },
    { code: "DEP-MEC", name: "Mechanical Workshop (DEP-MEC)" },
    { code: "DEP-BNP", name: "Body & Paint (DEP-BNP)" },
    { code: "DEP-PRT", name: "Spare Parts (DEP-PRT)" },
    { code: "DEP-ACC", name: "Accounts & Finance (DEP-ACC)" },
  ]

  const activeCount = employees.filter((e) => e.is_active).length
  const inactiveCount = employees.filter((e) => !e.is_active).length

  return (
    <>
      <PageHeading
        title="Staff Accounts & Governance"
        description="Enterprise RBAC administration, 7-action permission matrices, and instant account session revocation."
      >
        <Button variant="primary" onClick={() => setShowAddModal(true)}>
          <UserPlus size={16} />
          Add Employee
        </Button>
      </PageHeading>

      {/* KPI Metrics */}
      <div className="metrics" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
        <div className="metric-card">
          <div className="metric-top">
            <span className="metric-icon orange">
              <Users size={16} />
            </span>
          </div>
          <p>Total Staff Accounts</p>
          <strong>{employees.length}</strong>
          <small>Across 5 dealership operational departments</small>
        </div>

        <div className="metric-card">
          <div className="metric-top">
            <span className="metric-icon green">
              <ShieldCheck size={16} />
            </span>
          </div>
          <p>Active Authorized</p>
          <strong>{activeCount}</strong>
          <small>Verified with active authentication sessions</small>
        </div>

        <div className="metric-card">
          <div className="metric-top">
            <span className="metric-icon red">
              <Power size={16} />
            </span>
          </div>
          <p>Deactivated Accounts</p>
          <strong>{inactiveCount}</strong>
          <small>Access revoked; sessions terminated at 0ms latency</small>
        </div>
      </div>

      {/* Main Card with Filter Bar and Table */}
      <div className="card">
        <div className="filter-bar">
          <div className="table-search">
            <Search size={16} />
            <input
              placeholder="Search by name, email, or contact number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
          >
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>EMPLOYEE</th>
                <th>DEPARTMENT</th>
                <th>ASSIGNED ROLE</th>
                <th>STATUS</th>
                <th style={{ textAlign: "right" }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    Loading staff records from database...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: "32px", color: "var(--muted)" }}>
                    No employee accounts found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp, i) => (
                  <tr key={emp.id} className="interactive-row">
                    <td>
                      <div className="customer-cell">
                        <Avatar name={emp.full_name} color={i} />
                        <div>
                          <strong>{emp.full_name}</strong>
                          <small>
                            {emp.email} {emp.phone ? `· ${emp.phone}` : ""}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="plate">
                        {emp.department_code || "DEP-MEC"}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: "#434b59" }}>
                        {emp.role_name || emp.role}
                      </strong>
                      <small style={{ display: "block", color: "var(--muted)", textTransform: "uppercase" }}>
                        {emp.role_code || emp.role}
                      </small>
                    </td>
                    <td>
                      <Badge>{emp.is_active ? "Active" : "Cancelled"}</Badge>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setSelectedEmployee(emp)
                            setShowPermsModal(true)
                          }}
                          style={{ padding: "4px 8px", minHeight: "28px", fontSize: "10px" }}
                        >
                          <Shield size={12} />
                          Permissions
                        </Button>
                        <Button
                          variant={emp.is_active ? "ghost" : "primary"}
                          onClick={() => handleToggleActive(emp)}
                          style={{
                            padding: "4px 8px",
                            minHeight: "28px",
                            fontSize: "10px",
                            color: emp.is_active ? "var(--red)" : undefined,
                          }}
                        >
                          <Power size={12} />
                          {emp.is_active ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Employee Modal */}
      {showAddModal && (
        <Modal title="Add New Employee Account" onClose={() => setShowAddModal(false)}>
          <form onSubmit={handleCreateEmployee} className="form">
            {errorMessage && (
              <div className="warning-box" style={{ background: "#fdf0f0", borderColor: "#fbd3d3", color: "var(--red)" }}>
                <p>{errorMessage}</p>
              </div>
            )}

            <label>
              Full Name *
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g. Tariq Mehmood"
              />
            </label>

            <div className="form-grid">
              <label>
                Official Email Address *
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="tariq@pitperks.local"
                />
              </label>

              <label>
                Contact Phone
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="0300 1234567"
                />
              </label>
            </div>

            <div className="form-grid">
              <label>
                Department Scoping *
                <select
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                >
                  <option value="DEP-SLS">Vehicle Sales (DEP-SLS)</option>
                  <option value="DEP-MEC">Mechanical Workshop (DEP-MEC)</option>
                  <option value="DEP-BNP">Body & Paint (DEP-BNP)</option>
                  <option value="DEP-PRT">Spare Parts (DEP-PRT)</option>
                  <option value="DEP-ACC">Accounts & Finance (DEP-ACC)</option>
                </select>
              </label>

              <label>
                Assigned Role *
                <select
                  value={newRoleId}
                  onChange={(e) => setNewRoleId(e.target.value)}
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Initial Account Password *
              <input
                type="text"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                style={{ fontFamily: "monospace" }}
              />
              <span className="cell-sub">
                Staff member will be prompted to update this password upon initial login.
              </span>
            </label>

            <div className="form-actions">
              <Button variant="ghost" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" disabled={submitting}>
                {submitting ? "Creating Account..." : "Create Account"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Permissions Matrix Inspector Modal */}
      {showPermsModal && selectedEmployee && (
        <Modal
          title={`Permission Matrix: ${selectedEmployee.full_name}`}
          onClose={() => setShowPermsModal(false)}
        >
          <div style={{ padding: "20px 25px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "12px 16px",
                background: "var(--orange-bg)",
                border: "1px solid #f6e0d3",
                borderRadius: "8px",
                marginBottom: "16px",
              }}
            >
              <div>
                <strong style={{ color: "#846c5b", display: "block", fontSize: "12px" }}>
                  Role: {selectedEmployee.role_name || selectedEmployee.role}
                </strong>
                <span style={{ fontSize: "10px", color: "var(--brand)" }}>
                  Department: {selectedEmployee.department_code || "DEP-MEC"}
                </span>
              </div>
              <Badge>
                {selectedEmployee.role === "owner" || selectedEmployee.role === "director"
                  ? "Approved"
                  : "Recorded"}
              </Badge>
            </div>

            <p className="muted" style={{ marginBottom: "16px", fontSize: "11px" }}>
              7-Action enterprise RBAC permission matrix for this account across primary dealership operational resources:
            </p>

            <div className="table-scroll" style={{ border: "1px solid var(--border)", borderRadius: "8px" }}>
              <table>
                <thead>
                  <tr>
                    <th>RESOURCE</th>
                    <th style={{ textAlign: "center" }}>VIEW</th>
                    <th style={{ textAlign: "center" }}>CREATE</th>
                    <th style={{ textAlign: "center" }}>EDIT</th>
                    <th style={{ textAlign: "center" }}>APPROVE</th>
                    <th style={{ textAlign: "center" }}>EXPORT</th>
                    <th style={{ textAlign: "center" }}>REVERSE</th>
                    <th style={{ textAlign: "center" }}>DELETE</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const activeRole = roles.find(
                      (r) => r.code === selectedEmployee.role || r.code === selectedEmployee.role_code
                    )
                    const isSuper =
                      selectedEmployee.role === "owner" || selectedEmployee.role === "director"

                    const resources = [
                      "work_orders",
                      "invoices",
                      "receipts",
                      "parts",
                      "customers",
                      "users",
                      "organization",
                    ]

                    return resources.map((resKey) => {
                      const perm = activeRole?.permissions?.find((p) => p.resource === resKey)

                      const renderAction = (val?: boolean) => {
                        const effective = isSuper || Boolean(val)
                        return effective ? (
                          <Check size={14} style={{ color: "var(--green)", margin: "0 auto" }} />
                        ) : (
                          <X size={14} style={{ color: "#d1d5db", margin: "0 auto" }} />
                        )
                      }

                      return (
                        <tr key={resKey}>
                          <td style={{ fontFamily: "monospace", fontWeight: 600 }}>
                            {resKey}
                          </td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_view)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_create)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_edit)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_approve)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_export)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_reverse)}</td>
                          <td style={{ textAlign: "center" }}>{renderAction(perm?.can_delete)}</td>
                        </tr>
                      )
                    })
                  })()}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px" }}>
              <Button variant="primary" onClick={() => setShowPermsModal(false)}>
                Done
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

export default EmployeesAdminPage
