import React, { useEffect, useState } from "react"
import { fetchBackendApi } from "../../api/client"

export function InsurancePage() {
  const [companies, setCompanies] = useState<any[]>([])
  const [claims, setClaims] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let mounted = true
    setLoading(true)
    Promise.all([
      fetchBackendApi<{ items: any[] }>("insurance/companies"),
      fetchBackendApi<{ items: any[] }>("insurance/claims").catch(() => ({ items: [] })),
    ])
      .then(([compRes, claimRes]) => {
        if (!mounted) return
        setCompanies(compRes?.items || [])
        setClaims(claimRes?.items || [])
      })
      .catch((err) => {
        if (mounted) setError(err?.message || "Failed to load insurance data")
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
      <h1 style={{ fontSize: "22px", fontWeight: 700, marginBottom: "6px" }}>Insurance Providers & Claims</h1>
      <p style={{ fontSize: "13px", color: "#6b7280", marginBottom: "20px" }}>
        Body & Paint surveyor estimates, insurer payable vs. customer deductible split billing
      </p>

      {error && (
        <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: "8px", marginBottom: "16px", fontSize: "13px" }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: "32px", textAlign: "center", color: "#6b7280", fontSize: "13px" }}>Loading insurance records...</div>
      ) : (
        <div style={{ display: "grid", gap: "20px" }}>
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", padding: "16px" }}>
            <h2 style={{ fontSize: "15px", fontWeight: 700, margin: "0 0 10px" }}>Panel Insurance Companies ({companies.length})</h2>
            {companies.length === 0 ? (
              <div style={{ fontSize: "13px", color: "#6b7280" }}>No insurance companies registered yet.</div>
            ) : (
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {companies.map((c) => (
                  <div key={c.id} style={{ padding: "8px 12px", border: "1px solid #e5e7eb", borderRadius: "8px", fontSize: "13px" }}>
                    <strong>{c.name}</strong> {c.panel_code ? `(${c.panel_code})` : ""}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "10px", overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #e5e7eb", fontWeight: 700, fontSize: "15px" }}>
              Insurance Claims ({claims.length})
            </div>
            {claims.length === 0 ? (
              <div style={{ padding: "24px", textAlign: "center", color: "#6b7280", fontSize: "13px" }}>No insurance claims recorded.</div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", textAlign: "left" }}>
                <thead>
                  <tr style={{ background: "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                    <th style={{ padding: "10px 14px" }}>Claim #</th>
                    <th style={{ padding: "10px 14px" }}>Insurer</th>
                    <th style={{ padding: "10px 14px" }}>Customer</th>
                    <th style={{ padding: "10px 14px" }}>Insurer Payable</th>
                    <th style={{ padding: "10px 14px" }}>Deductible</th>
                    <th style={{ padding: "10px 14px" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((cl) => (
                    <tr key={cl.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                      <td style={{ padding: "10px 14px", fontFamily: "monospace", fontWeight: 700 }}>{cl.claim_number}</td>
                      <td style={{ padding: "10px 14px" }}>{cl.insurer_name}</td>
                      <td style={{ padding: "10px 14px" }}>{cl.customer_name}</td>
                      <td style={{ padding: "10px 14px" }}>PKR {Number(cl.insurer_payable || 0).toLocaleString()}</td>
                      <td style={{ padding: "10px 14px" }}>PKR {Number(cl.customer_deductible || 0).toLocaleString()}</td>
                      <td style={{ padding: "10px 14px" }}>{cl.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
