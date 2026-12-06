import React, { useEffect, useState } from "react"
import { fetchBackendApi } from "../../api/client"

type SalesSection = "leads" | "stock" | "bookings" | "refunds" | "deliveries" | "reports"

export function SalesWorkspacePage({ section }: { section: SalesSection }) {
  const [items, setItems] = useState<any[]>([])
  const [report, setReport] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let mounted = true
    setLoading(true)
    setError("")
    const endpoint = `sales/${section}`
    fetchBackendApi<any>(endpoint)
      .then((res) => {
        if (!mounted) return
        if (section === "reports") setReport(res)
        else setItems(res?.items || [])
      })
      .catch((err) => {
        if (mounted) setError(err?.message || "Failed to load sales data")
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [section])

  const titles: Record<SalesSection, string> = {
    leads: "Customer Leads (CRM)",
    stock: "Showroom Vehicle Stock",
    bookings: "Vehicle Sales Bookings (PBO)",
    refunds: "Booking Refunds & Cancellations",
    deliveries: "Vehicle Delivery & Gate Pass",
    reports: "Vehicle Sales Overview & Reports",
  }

  return (
    <div style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "22px", fontWeight: 700, marginBottom: "6px" }}>{titles[section]}</h1>
      <p style={{ fontSize: "13px", color: "#6b7280", marginBottom: "20px" }}>
        AutoCare Dealer & ERP Showroom Operations
      </p>

      {error && (
        <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: "8px", marginBottom: "16px", fontSize: "13px" }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: "32px", textAlign: "center", color: "#6b7280", fontSize: "13px" }}>Loading...</div>
      ) : section === "reports" && report ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Total Leads</div>
            <div style={{ fontSize: "24px", fontWeight: 700, marginTop: "6px" }}>{report.leads?.total ?? 0}</div>
            <div style={{ fontSize: "11px", color: "#16a34a" }}>{report.leads?.qualified ?? 0} qualified</div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Showroom Stock</div>
            <div style={{ fontSize: "24px", fontWeight: 700, marginTop: "6px" }}>{report.stock?.in_stock ?? 0}</div>
            <div style={{ fontSize: "11px", color: "#6b7280" }}>PKR {Number(report.stock?.stock_value || 0).toLocaleString()}</div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Vehicle Bookings</div>
            <div style={{ fontSize: "24px", fontWeight: 700, marginTop: "6px" }}>{report.bookings?.total ?? 0}</div>
            <div style={{ fontSize: "11px", color: "#2563eb" }}>Advances: PKR {Number(report.bookings?.total_advances || 0).toLocaleString()}</div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Deliveries Completed</div>
            <div style={{ fontSize: "24px", fontWeight: 700, marginTop: "6px" }}>{report.deliveries?.total ?? 0}</div>
          </div>
        </div>
      ) : (
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden" }}>
          {items.length === 0 ? (
            <div style={{ padding: "32px", textAlign: "center", color: "#6b7280", fontSize: "13px" }}>
              No records found for {titles[section]}.
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                  <th style={{ padding: "10px 14px" }}>Reference / Name</th>
                  <th style={{ padding: "10px 14px" }}>Details</th>
                  <th style={{ padding: "10px 14px" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "10px 14px", fontWeight: 600 }}>
                      {item.lead_name || item.pbo_number || item.gate_pass_number || item.vin || item.id}
                    </td>
                    <td style={{ padding: "10px 14px", color: "#4b5563" }}>
                      {item.interested_model || item.customer_name || `${item.make || ""} ${item.model || ""}`.trim() || item.reason || "—"}
                    </td>
                    <td style={{ padding: "10px 14px" }}>
                      <span style={{ padding: "2px 8px", borderRadius: "999px", background: "#f3f4f6", fontSize: "11px", fontWeight: 600 }}>
                        {item.status || "Completed"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
