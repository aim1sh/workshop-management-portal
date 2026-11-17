import React, { useEffect, useState } from "react"
import { Building2, Plus, Users, ShieldAlert, CheckCircle2, Loader2, Wrench, Search, MapPin, Mail, Phone, Calendar } from "lucide-react"
import { fetchBackendApi } from "../../api/client"

interface TenantItem {
  id: string
  name: string
  code: string
  city: string
  address: string
  phone: string
  email: string
  created_at: string
  workshop_count: string | number
  user_count: string | number
  workshops?: Array<{ id: string; name: string; city: string }>
}

interface PlatformOverview {
  totalDealerships: number
  totalWorkshops: number
  totalActiveUsers: number
  totalActiveWorkOrders: number
}

export function PlatformAdminPage() {
  const [overview, setOverview] = useState<PlatformOverview | null>(null)
  const [tenants, setTenants] = useState<TenantItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [search, setSearch] = useState("")

  const [formData, setFormData] = useState({
    dealershipName: "",
    dealershipCode: "",
    city: "Lahore",
    address: "",
    phone: "",
    email: "",
    directorName: "",
    directorEmail: "",
    directorPassword: "DemoPassword123!",
  })

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    setError("")
    try {
      const [overRes, tenRes] = await Promise.all([
        fetchBackendApi<PlatformOverview>("platform/overview"),
        fetchBackendApi<{ items: TenantItem[] }>("platform/tenants"),
      ])
      if (overRes) setOverview(overRes)
      if (tenRes?.items) setTenants(tenRes.items)
    } catch (err: any) {
      setError(err.message || "Failed to load platform data")
    } finally {
      setLoading(false)
    }
  }

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    setSuccess("")

    try {
      const res = await fetchBackendApi<{ success: boolean; message: string; tenant: any }>("platform/tenants", {
        method: "POST",
        body: JSON.stringify(formData),
      })
      if (res?.success) {
        setSuccess(res.message || "Tenant onboarded successfully!")
        setShowModal(false)
        setFormData({
          dealershipName: "",
          dealershipCode: "",
          city: "Lahore",
          address: "",
          phone: "",
          email: "",
          directorName: "",
          directorEmail: "",
          directorPassword: "DemoPassword123!",
        })
        loadData()
      }
    } catch (err: any) {
      setError(err.message || "Failed to onboard tenant")
    } finally {
      setSubmitting(false)
    }
  }

  const filteredTenants = tenants.filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.code.toLowerCase().includes(search.toLowerCase()) ||
    t.city.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ padding: "24px", maxWidth: "1280px", margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                background: "#eff6ff",
                color: "#2563eb",
                padding: "2px 8px",
                borderRadius: "4px",
                border: "1px solid #bfdbfe",
              }}
            >
              Platform Governance
            </span>
            <span style={{ fontSize: "12px", color: "#6b7280" }}>Global Administration Console</span>
          </div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, color: "#111827", margin: "6px 0 0 0" }}>
            Multi-Tenant Management & Onboarding
          </h1>
        </div>

        <button
          onClick={() => {
            setError("")
            setSuccess("")
            setShowModal(true)
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            background: "var(--brand, #ee703d)",
            color: "#fff",
            fontWeight: 600,
            fontSize: "13px",
            padding: "9px 16px",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
            boxShadow: "0 1px 2px 0 rgba(0,0,0,0.05)",
          }}
        >
          <Plus size={16} />
          Onboard New Business Tenant
        </button>
      </div>

      {success && (
        <div
          style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "20px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: "#166534",
            fontSize: "13px",
          }}
        >
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "20px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: "#991b1b",
            fontSize: "13px",
          }}
        >
          <ShieldAlert size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "16px",
          marginBottom: "28px",
        }}
      >
        <div
          style={{
            background: "#fff",
            borderRadius: "10px",
            border: "1px solid #e5e7eb",
            padding: "18px 20px",
            boxShadow: "0 1px 3px 0 rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Total Tenants</span>
            <Building2 size={18} style={{ color: "#3b82f6" }} />
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "#111827", marginTop: "8px" }}>
            {overview ? overview.totalDealerships : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#10b981", fontWeight: 500 }}>Active business entities</span>
        </div>

        <div
          style={{
            background: "#fff",
            borderRadius: "10px",
            border: "1px solid #e5e7eb",
            padding: "18px 20px",
            boxShadow: "0 1px 3px 0 rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Operating Workshops</span>
            <Wrench size={18} style={{ color: "#ee703d" }} />
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "#111827", marginTop: "8px" }}>
            {overview ? overview.totalWorkshops : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#6b7280" }}>Across all dealership networks</span>
        </div>

        <div
          style={{
            background: "#fff",
            borderRadius: "10px",
            border: "1px solid #e5e7eb",
            padding: "18px 20px",
            boxShadow: "0 1px 3px 0 rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Provisioned Users</span>
            <Users size={18} style={{ color: "#10b981" }} />
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "#111827", marginTop: "8px" }}>
            {overview ? overview.totalActiveUsers : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#6b7280" }}>Employees with active access</span>
        </div>

        <div
          style={{
            background: "#fff",
            borderRadius: "10px",
            border: "1px solid #e5e7eb",
            padding: "18px 20px",
            boxShadow: "0 1px 3px 0 rgba(0,0,0,0.03)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Active Jobs Network</span>
            <Calendar size={18} style={{ color: "#8b5cf6" }} />
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "#111827", marginTop: "8px" }}>
            {overview ? overview.totalActiveWorkOrders : "..."}
          </div>
          <span style={{ fontSize: "11px", color: "#6b7280" }}>Live work orders in bays</span>
        </div>
      </div>

      {/* Tenants Table */}
      <div
        style={{
          background: "#fff",
          borderRadius: "12px",
          border: "1px solid #e5e7eb",
          overflow: "hidden",
          boxShadow: "0 1px 3px 0 rgba(0,0,0,0.02)",
        }}
      >
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid #e5e7eb",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <h3 style={{ fontSize: "15px", fontWeight: 600, color: "#111827", margin: 0 }}>
              Registered Business Tenants ({filteredTenants.length})
            </h3>
            <span style={{ fontSize: "12px", color: "#6b7280" }}>
              Each tenant operates with dedicated departments, isolated records, and independent role permissions.
            </span>
          </div>

          <div style={{ position: "relative", width: "240px" }}>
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
              placeholder="Search tenants..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "7px 10px 7px 32px",
                fontSize: "12px",
                border: "1px solid #d1d5db",
                borderRadius: "6px",
                outline: "none",
              }}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#6b7280" }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: "0 auto 8px auto", color: "var(--brand)" }} />
            <span style={{ fontSize: "12px" }}>Loading platform tenants...</span>
          </div>
        ) : filteredTenants.length === 0 ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#9ca3af", fontSize: "13px" }}>
            No tenants match your search filter.
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb", color: "#4b5563" }}>
                <th style={{ padding: "12px 20px", fontWeight: 600 }}>Dealership Name</th>
                <th style={{ padding: "12px 16px", fontWeight: 600 }}>Code</th>
                <th style={{ padding: "12px 16px", fontWeight: 600 }}>City</th>
                <th style={{ padding: "12px 16px", fontWeight: 600 }}>Workshops</th>
                <th style={{ padding: "12px 16px", fontWeight: 600 }}>Staff Users</th>
                <th style={{ padding: "12px 20px", fontWeight: 600 }}>Created Date</th>
              </tr>
            </thead>
            <tbody>
              {filteredTenants.map((t) => (
                <tr key={t.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td style={{ padding: "14px 20px" }}>
                    <div style={{ fontWeight: 600, color: "#111827" }}>{t.name}</div>
                    <div style={{ fontSize: "11px", color: "#6b7280" }}>{t.address || t.email}</div>
                  </td>
                  <td style={{ padding: "14px 16px" }}>
                    <span
                      style={{
                        fontFamily: "monospace",
                        fontSize: "12px",
                        fontWeight: 700,
                        background: "#f3f4f6",
                        padding: "2px 6px",
                        borderRadius: "4px",
                        color: "#374151",
                      }}
                    >
                      {t.code}
                    </span>
                  </td>
                  <td style={{ padding: "14px 16px", color: "#4b5563" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <MapPin size={13} style={{ color: "#9ca3af" }} />
                      <span>{t.city}</span>
                    </div>
                  </td>
                  <td style={{ padding: "14px 16px" }}>
                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        background: "#eff6ff",
                        color: "#1d4ed8",
                        padding: "2px 8px",
                        borderRadius: "999px",
                      }}
                    >
                      {t.workshop_count} Workshop{Number(t.workshop_count) !== 1 ? "s" : ""}
                    </span>
                  </td>
                  <td style={{ padding: "14px 16px" }}>
                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        background: "#f0fdf4",
                        color: "#15803d",
                        padding: "2px 8px",
                        borderRadius: "999px",
                      }}
                    >
                      {t.user_count} User{Number(t.user_count) !== 1 ? "s" : ""}
                    </span>
                  </td>
                  <td style={{ padding: "14px 20px", color: "#6b7280", fontSize: "12px" }}>
                    {t.created_at ? new Date(t.created_at).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Onboard Modal */}
      {showModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "540px",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #e5e7eb",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#111827" }}>
                  Onboard New Business Tenant
                </h3>
                <span style={{ fontSize: "12px", color: "#6b7280" }}>
                  Provisions dealership, standard departments, RBAC roles, and Director account.
                </span>
              </div>
              <button
                onClick={() => setShowModal(false)}
                style={{ background: "none", border: "none", fontSize: "18px", cursor: "pointer", color: "#9ca3af" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleOnboard} style={{ padding: "20px 24px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Dealership Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Falcon Motors"
                    value={formData.dealershipName}
                    onChange={(e) => setFormData({ ...formData, dealershipName: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: "13px",
                      border: "1px solid #d1d5db",
                      borderRadius: "6px",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Dealership Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PP-03"
                    value={formData.dealershipCode}
                    onChange={(e) => setFormData({ ...formData, dealershipCode: e.target.value.toUpperCase() })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: "13px",
                      border: "1px solid #d1d5db",
                      borderRadius: "6px",
                      outline: "none",
                      textTransform: "uppercase",
                      fontFamily: "monospace",
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: "13px",
                      border: "1px solid #d1d5db",
                      borderRadius: "6px",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                    Official Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="info@falconmotors.example"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: "13px",
                      border: "1px solid #d1d5db",
                      borderRadius: "6px",
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#374151", marginBottom: "4px" }}>
                  Physical Address
                </label>
                <input
                  type="text"
                  placeholder="Plot 14, Industrial Area, Sector I-9"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: "13px",
                    border: "1px solid #d1d5db",
                    borderRadius: "6px",
                    outline: "none",
                  }}
                />
              </div>

              <div
                style={{
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  borderRadius: "8px",
                  padding: "12px 14px",
                  marginBottom: "16px",
                }}
              >
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#92400e", marginBottom: "8px" }}>
                  Initial Managing Director Account
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "8px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#78350f", marginBottom: "3px" }}>
                      Director Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Imran Ashraf"
                      value={formData.directorName}
                      onChange={(e) => setFormData({ ...formData, directorName: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "6px 8px",
                        fontSize: "12px",
                        border: "1px solid #d1d5db",
                        borderRadius: "5px",
                        outline: "none",
                        background: "#fff",
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#78350f", marginBottom: "3px" }}>
                      Director Email *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="imran@falconmotors.example"
                      value={formData.directorEmail}
                      onChange={(e) => setFormData({ ...formData, directorEmail: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "6px 8px",
                        fontSize: "12px",
                        border: "1px solid #d1d5db",
                        borderRadius: "5px",
                        outline: "none",
                        background: "#fff",
                      }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#78350f", marginBottom: "3px" }}>
                    Initial Password *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.directorPassword}
                    onChange={(e) => setFormData({ ...formData, directorPassword: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "6px 8px",
                      fontSize: "12px",
                      border: "1px solid #d1d5db",
                      borderRadius: "5px",
                      outline: "none",
                      background: "#fff",
                      fontFamily: "monospace",
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "20px" }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: "8px 14px",
                    background: "#fff",
                    border: "1px solid #d1d5db",
                    borderRadius: "6px",
                    fontSize: "13px",
                    fontWeight: 500,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: "8px 16px",
                    background: "var(--brand, #ee703d)",
                    color: "#fff",
                    border: "none",
                    borderRadius: "6px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: submitting ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  {submitting ? "Provisioning..." : "Onboard Tenant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

