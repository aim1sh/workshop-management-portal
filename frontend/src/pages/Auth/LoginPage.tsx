import React, { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Lock,
  Mail,
  AlertCircle,
  Wrench,
  ShieldCheck,
  ArrowRight,
  Loader2,
  Building2,
  Globe,
  UserCheck,
  ShieldAlert,
  Info,
  CheckCircle2,
} from "lucide-react"
import {
  fetchBackendApi,
  setStoredToken,
  setActiveDepartmentCode,
  setActiveWorkshopId,
  BACKEND_API_URL,
} from "../../api/client"
import { Button } from "../../components/ui"
import {
  FALLBACK_DEMO_DATA,
  type DemoAccount,
  type DemoAccountsResponse,
  type DemoBusiness,
} from "../../data/fallbackDemoAccounts"

interface LoginPageProps {
  onLoginSuccess?: (user: unknown) => void
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demoData, setDemoData] = useState<DemoAccountsResponse>(FALLBACK_DEMO_DATA)
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  const [selectedTab, setSelectedTab] = useState<string>("PP-01")
  const [signingInEmail, setSigningInEmail] = useState<string | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    // If explicitly disabled in env, skip fetch and disable
    if (import.meta.env.VITE_ENABLE_DEMO_ACCOUNTS === "false") {
      setDemoData({ enabled: false, businesses: [] })
      return
    }

    fetchBackendApi<DemoAccountsResponse>("auth/demo-accounts")
      .then((res) => {
        if (res && res.enabled && res.businesses?.length > 0) {
          setDemoData(res)
          setBackendOnline(true)
          if (!selectedTab || selectedTab === "PP-01") {
            setSelectedTab(res.businesses[0].code)
          }
        } else {
          setBackendOnline(false)
        }
      })
      .catch(() => {
        // Keep FALLBACK_DEMO_DATA so the instant login section is never blank or missing
        setBackendOnline(false)
      })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const data = await fetchBackendApi<{
        token: string
        user: { id: string; name: string; email: string; role: string }
      }>("auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      })

      if (data?.token) {
        setStoredToken(data.token)
      }

      // Load real session before transitioning
      const session = await fetchBackendApi<{ user: unknown }>("session").catch(() => null)

      if (onLoginSuccess) {
        onLoginSuccess(session?.user || data.user)
      }

      navigate("/")
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Sign-in failed. Please verify your credentials."
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  async function handleDemoLogin(account: DemoAccount) {
    setError(null)
    setSigningInEmail(account.email)

    try {
      // 1. Clear previous session & cached tenant data to guarantee fresh context
      setStoredToken(null)
      await fetchBackendApi("auth/logout", { method: "POST" }).catch(() => {})

      // 2. Set new tenant workshop & department in client context
      setActiveDepartmentCode(account.departmentCode || "")
      setActiveWorkshopId(account.workshopId || null)

      // 3. Authenticate through demo-login endpoint when Quick Login is enabled
      const data = await fetchBackendApi<{
        token: string
        user: { id: string; name: string; email: string; role: string }
      }>("auth/demo-login", {
        method: "POST",
        body: JSON.stringify({
          email: account.email,
        }),
      })

      if (data?.token) {
        setStoredToken(data.token)
      }

      // 4. Load fresh session to guarantee identity, tenant, and RBAC actions are active
      const session = await fetchBackendApi<{ user: unknown }>("session")

      if (onLoginSuccess) {
        onLoginSuccess(session?.user || data.user)
      }

      navigate("/")
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication error."
      if (
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("Failed to load") ||
        msg.includes("Load failed")
      ) {
        setError(
          `Cannot connect to backend server at ${BACKEND_API_URL}. Please ensure the backend is running: cd backend && npm run migrate && npm run seed:demo && npm start`
        )
      } else if (msg.toLowerCase().includes("invalid email or password")) {
        setEmail(account.email)
        setPassword("")
        setError(`Custom password required for ${account.email} — please enter your password below.`)
      } else {
        setError(`Failed to sign in as ${account.roleName} (${account.email}): ${msg}`)
      }
    } finally {
      setSigningInEmail(null)
    }
  }

  const activeBusiness = demoData?.businesses?.find((b) => b.code === selectedTab)

  return (
    <div className="min-h-screen bg-[#f7f8fa] flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 text-[#292c32]">
      {/* Brand Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center gap-2 mb-2">
          <span className="brand-mark">
            <Wrench size={18} />
          </span>
          <span className="font-['Manrope'] text-3xl font-extrabold tracking-tight text-[#292c32]">
            Pit<span className="brand-orange">Perks</span>
          </span>
        </div>
        <p className="text-xs text-[#8b909a] font-medium tracking-wide">
          Multi-Tenant Workshop & Dealership Management Portal
        </p>
      </div>

      {/* Main Login Card */}
      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="card p-7 shadow-[0_12px_40px_rgba(32,36,43,0.06)] border border-[#e9ebee]">
          <div className="mb-5 pb-3.5 border-b border-[#edf0f3]">
            <h2 className="text-base font-bold text-[#292c32]">Sign In to Workspace</h2>
            <p className="text-xs text-[#8b909a] mt-0.5">
              Enter authorized staff credentials or use a demonstration account below.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-[#fdf0f0] border border-[#fbd3d3] rounded-lg flex items-start gap-2.5 text-[#d96e6e] text-xs">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-[#db6e6e]" />
              <div>
                <strong className="font-semibold block">Authentication Error</strong>
                <span className="mt-0.5 block">{error}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="staff-email" className="block text-[11px] font-semibold text-[#6f7887] uppercase tracking-wider mb-1.5">
                Staff Email Address
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#9ca6b3]">
                  <Mail size={15} />
                </span>
                <input
                  id="staff-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. hassan@autocare.example"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#e3e6eb] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#ee703d]/30 focus:border-[#ee703d]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="staff-password" className="block text-[11px] font-semibold text-[#6f7887] uppercase tracking-wider">
                  Password
                </label>
                <span className="text-[11px] text-[#9ca6b3]">Security Protected</span>
              </div>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#9ca6b3]">
                  <Lock size={15} />
                </span>
                <input
                  id="staff-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#e3e6eb] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#ee703d]/30 focus:border-[#ee703d]"
                />
              </div>
            </div>

            <div className="pt-1.5">
              <Button
                variant="primary"
                type="submit"
                disabled={loading}
                className="w-full justify-center text-xs py-2.5 shadow-sm"
              >
                {loading ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Workspace</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>

        <div className="mt-3.5 text-center text-xs text-[#9aa1ab] flex items-center justify-center gap-1.5">
          <ShieldCheck size={14} className="text-[#27936b]" />
          <span>PostgreSQL Session Protection & Lockout Active</span>
        </div>
      </div>

      {/* Available Demonstration Accounts Explorer (Only rendered when enabled) */}
      {demoData && demoData.enabled && demoData.businesses && demoData.businesses.length > 0 && (
        <div className="mt-9 sm:mx-auto sm:w-full sm:max-w-4xl">
          <div className="card p-6 border border-[#e9ebee] shadow-[0_12px_40px_rgba(32,36,43,0.06)] bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#edf0f3] gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#ee703d]" />
                  <h3 className="text-sm font-bold text-[#292c32] tracking-tight">
                    Available Demonstration Accounts & RBAC Explorer
                  </h3>
                </div>
                <p className="text-xs text-[#8b909a] mt-0.5">
                  Select any seeded role to immediately test tenant isolation and access control.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full self-start sm:self-auto ${
                  backendOnline === false
                    ? "text-amber-800 bg-amber-50 border border-amber-200"
                    : "text-[#ee703d] bg-[#fff2e9] border border-[#f9d9c6]"
                }`}
              >
                {backendOnline === false ? (
                  <>
                    <AlertCircle size={13} className="text-amber-600" /> Demo Mode (Backend Offline)
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={13} /> Local Dev & Demo Mode Active
                  </>
                )}
              </span>
            </div>

            {/* Business / Tenant Navigation Tabs */}
            <div className="flex flex-wrap gap-2 mt-4 pt-1 border-b border-[#edf0f3] pb-3">
              {demoData.businesses.map((biz) => {
                const isActive = selectedTab === biz.code
                return (
                  <button
                    key={biz.code}
                    type="button"
                    onClick={() => setSelectedTab(biz.code)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#ee703d] text-white shadow-sm"
                        : "bg-[#f7f8fa] text-[#515763] hover:bg-[#fff2e9] hover:text-[#ee703d] border border-[#e9ebee]"
                    }`}
                  >
                    <Building2 size={14} />
                    <span>{biz.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                        isActive ? "bg-white/20 text-white" : "bg-[#edf0f3] text-[#8b909a]"
                      }`}
                    >
                      {biz.city}
                    </span>
                  </button>
                )
              })}

              {/* Platform Administration Tab */}
              <button
                type="button"
                onClick={() => setSelectedTab("platform")}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  selectedTab === "platform"
                    ? "bg-[#292c32] text-white shadow-sm"
                    : "bg-[#f7f8fa] text-[#515763] hover:bg-[#edf0f3] border border-[#e9ebee]"
                }`}
              >
                <Globe size={14} />
                <span>Platform Administration</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                    demoData.platformAdmin?.implemented
                      ? selectedTab === "platform"
                        ? "bg-white/20 text-white"
                        : "bg-indigo-100 text-indigo-700"
                      : "bg-amber-500/20 text-amber-700"
                  }`}
                >
                  {demoData.platformAdmin?.implemented ? "Platform Admin" : "Reserved"}
                </span>
              </button>
            </div>

            {/* Business Context Bar */}
            {activeBusiness && (
              <div className="mt-3.5 mb-4 p-3 bg-[#fcfcfd] border border-[#edf0f3] rounded-lg flex items-center justify-between text-xs text-[#515763]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#292c32]">{activeBusiness.name}</span>
                  <span className="text-[#8b909a]">·</span>
                  <span className="text-[#6f7887]">{activeBusiness.address}</span>
                </div>
                <span className="font-mono text-[11px] text-[#8b909a] font-medium">
                  Tenant Code: <strong className="text-[#292c32]">{activeBusiness.code}</strong>
                </span>
              </div>
            )}

            {/* Role Cards Grid */}
            {selectedTab !== "platform" && activeBusiness && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeBusiness.accounts.map((acc) => {
                  const isSigningIn = signingInEmail === acc.email
                  return (
                    <div
                      key={acc.userId}
                      onClick={() => !signingInEmail && handleDemoLogin(acc)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer text-left flex flex-col justify-between ${
                        isSigningIn
                          ? "bg-[#fff2e9] border-[#ee703d] shadow-sm ring-2 ring-[#ee703d]/20"
                          : "bg-[#ffffff] border-[#e9ebee] hover:border-[#f9d9c6] hover:bg-[#fff9f6] hover:shadow-sm"
                      }`}
                    >
                      <div>
                        {/* Role & Department Header */}
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-[#fff2e9] text-[#ee703d] border border-[#f9d9c6]">
                            {acc.roleName}
                          </span>
                          <span className="text-[10px] font-mono text-[#8b909a] truncate">
                            {acc.departmentCode}
                          </span>
                        </div>

                        {/* Employee Identity */}
                        <h4 className="text-xs font-bold text-[#292c32] flex items-center gap-1.5">
                          <UserCheck size={14} className="text-[#ee703d]" />
                          <span>{acc.fullName}</span>
                        </h4>
                        <div className="text-[11px] font-mono text-[#8b909a] truncate mt-0.5 mb-2.5">
                          {acc.email}
                        </div>

                        {/* Intended Access Description */}
                        <p className="text-[11px] text-[#515763] leading-relaxed mb-3 line-clamp-2">
                          {acc.intendedAccess}
                        </p>
                      </div>

                      {/* Action Button */}
                      <button
                        type="button"
                        disabled={!!signingInEmail}
                        className={`w-full py-1.5 px-3 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                          isSigningIn
                            ? "bg-[#ee703d] text-white"
                            : "bg-[#f7f8fa] text-[#515763] hover:bg-[#ee703d] hover:text-white"
                        }`}
                      >
                        {isSigningIn ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>Authenticating...</span>
                          </>
                        ) : (
                          <>
                            <span>Sign in as {acc.roleName.split(" ")[0]}</span>
                            <ArrowRight size={12} />
                          </>
                        )}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Platform Super Admin Group (Explicitly Separated & Reported) */}
            {selectedTab === "platform" && (
              demoData.platformAdmin?.implemented && demoData.platformAdmin.accounts?.length ? (
                <div className="space-y-4">
                  <div className="p-3.5 bg-[#f5f6fa] border border-[#d8dbe5] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2">
                      <Globe size={16} className="text-[#3b49df] shrink-0" />
                      <div>
                        <span className="font-semibold text-[#292c32]">PitPerks Global Platform Network</span>
                        <span className="text-[#8b909a] mx-1.5">·</span>
                        <span className="text-[#6f7887]">Cross-Tenant Governance & Tenant Onboarding</span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#3b49df] font-semibold bg-[#e8eafc] px-2.5 py-0.5 rounded-full border border-[#c5cbff] self-start sm:self-auto">
                      PLATFORM
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {demoData.platformAdmin.accounts.map((acc) => {
                      const isSigningIn = signingInEmail === acc.email
                      return (
                        <div
                          key={acc.userId}
                          onClick={() => !signingInEmail && handleDemoLogin(acc)}
                          className={`p-4 rounded-xl border transition-all cursor-pointer text-left flex flex-col justify-between ${
                            isSigningIn
                              ? "bg-[#fff2e9] border-[#ee703d] shadow-sm ring-2 ring-[#ee703d]/20"
                              : "bg-[#ffffff] border-[#e9ebee] hover:border-[#3b49df]/50 hover:bg-[#f8f9ff] hover:shadow-sm"
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1 mb-2">
                              <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-[#e8eafc] text-[#3b49df] border border-[#c5cbff]">
                                {acc.roleName}
                              </span>
                              <span className="text-[10px] font-mono text-[#8b909a] truncate">
                                {acc.departmentCode}
                              </span>
                            </div>

                            <h4 className="text-xs font-bold text-[#292c32] flex items-center gap-1.5">
                              <ShieldCheck size={14} className="text-[#3b49df]" />
                              <span>{acc.fullName}</span>
                            </h4>
                            <div className="text-[11px] font-mono text-[#8b909a] truncate mt-0.5 mb-2.5">
                              {acc.email}
                            </div>

                            <p className="text-[11px] text-[#515763] leading-relaxed mb-4">
                              {acc.intendedAccess}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={!!signingInEmail}
                            className={`w-full py-2 px-3 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                              isSigningIn
                                ? "bg-[#3b49df] text-white"
                                : "bg-[#292c32] text-white hover:bg-[#1a1c20]"
                            }`}
                          >
                            {isSigningIn ? (
                              <>
                                <Loader2 size={13} className="animate-spin" />
                                <span>Authenticating...</span>
                              </>
                            ) : (
                              <>
                                <span>Sign in as Platform Super Admin</span>
                                <ArrowRight size={12} />
                              </>
                            )}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="py-6 px-4 bg-[#fafbfc] border border-[#e9ebee] rounded-xl text-center">
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto mb-3">
                    <ShieldAlert size={24} />
                  </div>
                  <h4 className="text-sm font-bold text-[#292c32] mb-1">
                    Platform Super Admin (Cross-Tenant)
                  </h4>
                  <div className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 mb-3">
                    Status: Not Implemented in Phase 0 Architecture
                  </div>
                  <p className="text-xs text-[#515763] max-w-lg mx-auto leading-relaxed mb-4">
                    {demoData.platformAdmin?.description ||
                      "Global cross-tenant administration is reserved for the Platform Governance phase. All current roles enforce strict tenant/dealership boundaries (Option A Row-Level Isolation)."}
                  </p>
                  <div className="p-3 bg-white border border-[#edf0f3] rounded-lg max-w-md mx-auto text-left text-xs text-[#6f7887] flex items-start gap-2">
                    <Info size={16} className="text-[#8b909a] shrink-0 mt-0.5" />
                    <span>
                      To test full administrative capabilities within a tenant, sign in as the{" "}
                      <strong className="text-[#292c32]">Managing Director</strong> of either{" "}
                      <em>PitPerks Flagship</em> or <em>Apex Motors</em>.
                    </span>
                  </div>
                </div>
              )
            )}

            {/* Multi-Tenant Security & Isolation Note */}
            <div className="mt-4 pt-3.5 border-t border-[#edf0f3] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#8b909a]">
              <div className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#27936b]" />
                <span>
                  Tenant isolation enforced: switching accounts clears previous sessions and loads
                  dealership-scoped records.
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#8b909a]">
                Standard Demo Password: <code>DemoPassword123!</code>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
