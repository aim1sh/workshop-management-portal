import React from "react"
import { useNavigate } from "react-router-dom"
import { ShieldAlert, ArrowLeft, Lock } from "lucide-react"
import { type AuthUser } from "./AuthGuard"
import { getAuthorizedLandingPage } from "../../hooks/usePermissions"

interface AccessDeniedProps {
  user: AuthUser | null
  resourceName?: string
  requiredPermission?: string
}

export function AccessDenied({ user, resourceName = "this page", requiredPermission = "view" }: AccessDeniedProps) {
  const navigate = useNavigate()
  const landingPage = getAuthorizedLandingPage(user)

  return (
    <div
      style={{
        minHeight: "70vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
      }}
    >
      <div
        style={{
          maxWidth: "480px",
          width: "100%",
          background: "#fff",
          borderRadius: "14px",
          border: "1px solid #fee2e2",
          boxShadow: "0 10px 25px -5px rgba(239, 68, 68, 0.08)",
          padding: "32px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            background: "#fef2f2",
            color: "#dc2626",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: "16px",
          }}
        >
          <ShieldAlert size={28} />
        </div>

        <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#111827", margin: "0 0 8px 0" }}>
          Access Denied (403 Forbidden)
        </h2>

        <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 20px 0", lineHeight: "1.5" }}>
          Your current role (<strong style={{ color: "#374151" }}>{user?.roleName || user?.role || "Staff"}</strong>)
          does not have permission to {requiredPermission} <strong style={{ color: "#374151" }}>{resourceName}</strong>.
        </p>

        <div
          style={{
            background: "#f9fafb",
            border: "1px solid #e5e7eb",
            borderRadius: "8px",
            padding: "12px",
            fontSize: "12px",
            color: "#4b5563",
            textAlign: "left",
            marginBottom: "24px",
            display: "flex",
            gap: "10px",
            alignItems: "flex-start",
          }}
        >
          <Lock size={16} style={{ color: "#9ca3af", marginTop: "2px", flexShrink: 0 }} />
          <span>
            PitPerks enforces strict Role-Based Access Control (RBAC). If your operational duties require access to this section, contact your Workshop Director to update your role permissions.
          </span>
        </div>

        <button
          onClick={() => navigate(landingPage)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            width: "100%",
            padding: "10px 16px",
            background: "var(--brand, #ee703d)",
            color: "#fff",
            fontWeight: 600,
            fontSize: "13px",
            borderRadius: "8px",
            border: "none",
            cursor: "pointer",
            boxShadow: "0 1px 2px 0 rgba(0,0,0,0.05)",
          }}
        >
          <ArrowLeft size={16} />
          Return to Authorized Workspace
        </button>
      </div>
    </div>
  )
}

