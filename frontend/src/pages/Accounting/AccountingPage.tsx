import React, { useEffect, useState } from "react"
import { fetchBackendApi } from "../../api/client"

export function AccountingPage() {
  const [accounts, setAccounts] = useState<any[]>([])
  const [pnl, setPnl] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let mounted = true
    setLoading(true)
    Promise.all([
      fetchBackendApi<{ items: any[] }>("accounting/accounts"),
      fetchBackendApi<any>("accounting/profit-loss").catch(() => null),
    ])
      .then(([accRes, pnlRes]) => {
        if (!mounted) return
        setAccounts(accRes?.items || [])
        if (pnlRes) setPnl(pnlRes)
      })
      .catch((err) => {
        if (mounted) setError(err?.message || "Failed to load accounting data")
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  return (
    <div style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "22px", fontWeight: 700, marginBottom: "6px" }}>Accounts & General Ledger</h1>
      <p style={{ fontSize: "13px", color: "#6b7280", marginBottom: "20px" }}>
        Standard 3S Automotive Chart of Accounts & Departmental Profit & Loss
      </p>

      {error && (
        <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: "8px", marginBottom: "16px", fontSize: "13px" }}>
          {error}
        </div>
      )}

      {pnl && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px", marginBottom: "20px" }}>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Total Revenue</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#16a34a", marginTop: "6px" }}>
              PKR {Number(pnl.totalRevenue || 0).toLocaleString()}
            </div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Total Expenses</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#dc2626", marginTop: "6px" }}>
              PKR {Number(pnl.totalExpenses || 0).toLocaleString()}
            </div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <div style={{ fontSize: "12px", color: "#6b7280" }}>Net Profit</div>
            <div style={{ fontSize: "22px", fontWeight: 700, color: "#111827", marginTop: "6px" }}>
              PKR {Number(pnl.netProfit || 0).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden" }}>
        {loading ? (
          <div style={{ padding: "32px", textAlign: "center", color: "#6b7280", fontSize: "13px" }}>Loading Chart of Accounts...</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                <th style={{ padding: "10px 14px" }}>Code</th>
                <th style={{ padding: "10px 14px" }}>Account Name</th>
                <th style={{ padding: "10px 14px" }}>Type</th>
                <th style={{ padding: "10px 14px" }}>Debit</th>
                <th style={{ padding: "10px 14px" }}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => (
                <tr key={acc.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td style={{ padding: "10px 14px", fontFamily: "monospace", fontWeight: 700 }}>{acc.code}</td>
                  <td style={{ padding: "10px 14px", fontWeight: 600 }}>{acc.name}</td>
                  <td style={{ padding: "10px 14px", textTransform: "capitalize" }}>{acc.account_type}</td>
                  <td style={{ padding: "10px 14px" }}>PKR {Number(acc.total_debit || 0).toLocaleString()}</td>
                  <td style={{ padding: "10px 14px" }}>PKR {Number(acc.total_credit || 0).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
