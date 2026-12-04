import React, { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { fetchBackendApi, getStoredToken, setStoredToken } from "../../api/client"

export interface WorkshopInfo {
  id: string
  name: string
  address?: string
  city?: string
  dealershipName?: string
  dealershipId?: string
  phone?: string
  email?: string
  operatingHours?: string
}

export interface AuthUser {
  id: string
  name: string
  email: string
  role: string
  roleName?: string
  permissions?: string[]
  actions?: Record<string, Record<string, boolean>>
  departmentCode?: string
  dealershipId?: string
  dealershipName?: string
  dealershipCode?: string
  isPlatformAdmin?: boolean
}

export interface TenantSubscriptionInfo {
  subscriptionStatus: "trial" | "active" | "past_due" | "cancelled" | "expired"
  isPastDue: boolean
  gracePeriodDays: number
  pastDueSince: string | null
  graceExtendedUntil: string | null
  graceExpiresAt: string | null
  isInGracePeriod: boolean
  isGraceExpired: boolean
  daysRemainingInGrace: number
  restrictedAccessPolicy: "warn_only" | "read_only" | "suspended"
  effectiveAccessMode: "full" | "warn" | "read_only" | "blocked"
  warningMessage: string | null
  trialEndsAt: string | null
  subscriptionEndsAt: string | null
}

export interface TenantInfo {
  id: string
  name: string
  code: string
  status: "active" | "suspended" | "pending" | "archived"
  isActive: boolean
  userLimit: number | null
  edition: { id: string | null; key: string; name: string }
  subscription: TenantSubscriptionInfo
}

export interface TenantCapabilities {
  modules: Record<string, boolean>
  features?: Record<string, boolean>
}

export interface NavigationItem {
  id: string
  key: string
  moduleKey: string
  featureKey: string | null
  routePath: string
  label: string
  group: string
  iconName: string
  order: number
  requiredResource: string
  requiredAction: string
  effectiveVisible: boolean
}

interface AuthGuardProps {
  children: React.ReactNode
  onUserLoaded?: (
    user: AuthUser,
    workshop?: WorkshopInfo,
    tenant?: TenantInfo | null,
    capabilities?: TenantCapabilities | null,
    navigation?: NavigationItem[],
  ) => void
}

export function AuthGuard({ children, onUserLoaded }: AuthGuardProps) {
  const [checking, setChecking] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    let isMounted = true

    async function checkAuth() {
      const token = getStoredToken()
      if (!token) {
        if (isMounted) {
          setAuthenticated(false)
          setChecking(false)
          navigate("/login")
        }
        return
      }

      try {
        const res = await fetchBackendApi<{
          user: AuthUser
          workshop?: WorkshopInfo
          tenant?: TenantInfo | null
          capabilities?: TenantCapabilities | null
          navigation?: NavigationItem[]
        }>("session")
        if (isMounted) {
          if (res?.user) {
            setAuthenticated(true)
            if (onUserLoaded) {
              onUserLoaded(res.user, res.workshop, res.tenant ?? null, res.capabilities ?? null, res.navigation ?? [])
            }
          } else {
            setStoredToken(null)
            setAuthenticated(false)
            navigate("/login")
          }
        }
      } catch {
        if (isMounted) {
          setStoredToken(null)
          setAuthenticated(false)
          navigate("/login")
        }
      } finally {
        if (isMounted) {
          setChecking(false)
        }
      }
    }

    checkAuth()

    return () => {
      isMounted = false
    }
  }, [navigate])

  if (checking) {
    return (
      <div style={{ minHeight: "100vh", background: "#f7f8fa", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--muted)", gap: "12px" }}>
        <Loader2 size={32} className="animate-spin" style={{ color: "var(--brand)" }} />
        <span style={{ fontSize: "12px", fontWeight: 550, color: "#515763", fontFamily: "'DM Sans', sans-serif" }}>
          Validating PitPerks Session...
        </span>
      </div>
    )
  }

  if (!authenticated) {
    return null
  }

  return <>{children}</>
}

