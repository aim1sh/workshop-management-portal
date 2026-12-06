import { useEffect, useRef, useState } from "react"
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom"
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Database,
  FileText,
  GitBranch,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Package,
  PanelLeftClose,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react"
import { Avatar, Badge, Button, Modal } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"
import { type AuthUser } from "../../components/auth/AuthGuard"
import { AccessDenied } from "../../components/auth/AccessDenied"
import PlatformDashboardSection from "./PlatformDashboardSection"
import {
  BusinessesListPage,
  BusinessDetailsPage,
  PlatformUsersPage,
  TenantActivityPage,
} from "./PlatformBusinessesSection"
import {
  ProductEditionsPage,
  ModulesFeaturesPage,
  FeatureDependenciesPage,
  PageMenuBuilderPage,
} from "./PlatformProductSection"
import {
  PlatformRolesPage,
  PlatformSubscriptionsPage,
  PlatformUsagePage,
  PlatformBackupsPage,
  PlatformAuditLogsPage,
  PlatformSettingsPage,
} from "./PlatformGovernanceSection"
import BusinessOnboardingPage from "./BusinessOnboardingPage"
import { EditionComparisonPage, EditionDetailPage } from "./EditionPages"

interface PlatformNavGroup {
  label: string
  items: Array<{ label: string; path: string; icon: LucideIcon }>
}

const PLATFORM_NAV_GROUPS: PlatformNavGroup[] = [
  {
    label: "PLATFORM",
    items: [{ label: "Platform Dashboard", path: "/platform", icon: LayoutDashboard }],
  },
  {
    label: "BUSINESS MANAGEMENT",
    items: [
      { label: "Businesses / Tenants", path: "/platform/businesses", icon: Building2 },
      { label: "Platform Users", path: "/platform/users", icon: Users },
      { label: "Tenant Activity", path: "/platform/activity", icon: Activity },
    ],
  },
  {
    label: "PRODUCT CONFIGURATION",
    items: [
      { label: "Product Editions", path: "/platform/editions", icon: Layers },
      { label: "Modules & Features", path: "/platform/modules", icon: Package },
      { label: "Feature Dependencies", path: "/platform/dependencies", icon: GitBranch },
    ],
  },
  {
    label: "PAGE CONFIGURATION",
    items: [{ label: "Page & Menu Builder", path: "/platform/page-builder", icon: LayoutGrid }],
  },
  {
    label: "PLATFORM ADMINISTRATION",
    items: [
      { label: "Platform Roles", path: "/platform/roles", icon: KeyRound },
      { label: "Plans & Subscriptions", path: "/platform/subscriptions", icon: CreditCard },
      { label: "Usage & Analytics", path: "/platform/usage", icon: BarChart3 },
      { label: "Backups & Data", path: "/platform/backups", icon: Database },
      { label: "Platform Audit Logs", path: "/platform/audit-logs", icon: FileText },
      { label: "Platform Settings", path: "/platform/settings", icon: Settings },
    ],
  },
]

const ALL_PLATFORM_LINKS = PLATFORM_NAV_GROUPS.flatMap((g) => g.items)

export default function PlatformLayout({
  currentUser,
  signOut,
}: {
  currentUser: AuthUser
  signOut: () => Promise<void>
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const [modal, setModal] = useState<"" | "notifications" | "account">("")
  const [toast, setToast] = useState("")
  const [search, setSearch] = useState("")
  const [alerts, setAlerts] = useState<any[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const notify = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(""), 4000)
  }

  useEffect(() => {
    document.title = "AutoCare · Platform Super Admin"
    setModal("")
  }, [location.pathname])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [])

  useEffect(() => {
    fetchBackendApi<any>("platform/overview")
      .then((res) => {
        if (res?.businessesRequiringAttention) setAlerts(res.businessesRequiringAttention)
      })
      .catch(() => {})
  }, [])

  const isOnboardRoute = location.pathname === "/platform/businesses/onboard"
  const isDetailRoute = !isOnboardRoute && location.pathname.startsWith("/platform/businesses/")
  const isEditionCompareRoute = location.pathname === "/platform/editions/compare"
  const isEditionDetailRoute = !isEditionCompareRoute && location.pathname.startsWith("/platform/editions/")
  const activeLink = ALL_PLATFORM_LINKS.find((l) => l.path === location.pathname)
  const pageTitle = isOnboardRoute
    ? "Onboard New Business"
    : isDetailRoute
      ? "Business Details"
      : isEditionCompareRoute
        ? "Compare Editions"
        : isEditionDetailRoute
          ? "Edition Details"
          : activeLink?.label || "Platform Administration"

  const quickResults =
    search.trim().length > 1
      ? ALL_PLATFORM_LINKS.filter((l) => l.label.toLowerCase().includes(search.toLowerCase())).slice(0, 6)
      : []

  return (
    <div className={`app ${collapsed ? "is-collapsed" : ""}`}>
      {mobile && <div className="drawer-backdrop" onClick={() => setMobile(false)} />}

      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <Link to="/platform" className="brand">
          <span className="brand-mark">
            <ShieldCheck size={20} strokeWidth={2.5} />
          </span>
          <span>
            Auto<span className="brand-orange">Care</span>
            <small>PLATFORM ADMIN</small>
          </span>
        </Link>

        <nav aria-label="Platform Sidebar">
          {PLATFORM_NAV_GROUPS.map((group) => {
            const isClosed = closedGroups.includes(group.label)
            return (
              <div className="nav-group" key={group.label}>
                <button
                  className="nav-label"
                  onClick={() =>
                    setClosedGroups(
                      isClosed ? closedGroups.filter((g) => g !== group.label) : [...closedGroups, group.label]
                    )
                  }
                >
                  <span>{group.label}</span>
                  <ChevronDown size={12} className={isClosed ? "rotate" : ""} />
                </button>
                {!isClosed &&
                  group.items.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.path === "/platform"}
                        className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                        onClick={() => setMobile(false)}
                      >
                        <Icon size={18} />
                        <span>{item.label}</span>
                      </NavLink>
                    )
                  })}
              </div>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <button
            className="nav-link"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle navigation drawer"
          >
            <PanelLeftClose size={17} />
            <span>{collapsed ? "Expand sidebar" : "Collapse"}</span>
          </button>
          <div className="sidebar-account">
            <Avatar name={currentUser?.name || "Platform Admin"} />
            <span>
              <strong>{currentUser?.name || "Platform Super Admin"}</strong>
              <small>Platform Super Admin</small>
            </span>
            <button onClick={() => setModal("account")} aria-label="Account settings">
              <Settings size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button className="mobile-toggle" onClick={() => setMobile(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
            <Link to="/platform">Platform Dashboard</Link>
            <ChevronRight size={12} />
            {isOnboardRoute ? (
              <>
                <Link to="/platform/businesses">Businesses</Link>
                <ChevronRight size={12} />
                <strong>Onboard New Business</strong>
              </>
            ) : isDetailRoute ? (
              <>
                <Link to="/platform/businesses">Businesses</Link>
                <ChevronRight size={12} />
                <strong>Business Details</strong>
              </>
            ) : isEditionCompareRoute ? (
              <>
                <Link to="/platform/editions">Product Editions</Link>
                <ChevronRight size={12} />
                <strong>Compare Editions</strong>
              </>
            ) : isEditionDetailRoute ? (
              <>
                <Link to="/platform/editions">Product Editions</Link>
                <ChevronRight size={12} />
                <strong>Edition Details</strong>
              </>
            ) : (
              <strong>{pageTitle}</strong>
            )}
          </div>

          <div className="topbar-right">
            <div className="global-search">
              <Search size={15} />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Jump to platform page (⌘K)"
                aria-label="Search platform pages"
              />
              <kbd>⌘K</kbd>
              {search && (
                <button onClick={() => setSearch("")} aria-label="Clear search" style={{ color: "#a0a5ad", padding: 0 }}>
                  <X size={13} />
                </button>
              )}
              {quickResults.length > 0 && (
                <div className="search-results">
                  <small>PLATFORM PAGES</small>
                  {quickResults.map((r) => (
                    <button
                      key={r.path}
                      onClick={() => {
                        navigate(r.path)
                        setSearch("")
                      }}
                    >
                      <span>{r.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="top-divider" />

            <button
              className="icon-btn notification-btn"
              onClick={() => setModal("notifications")}
              aria-label="Platform Notifications"
            >
              <Bell size={17} />
              {alerts.length > 0 && <i />}
            </button>

            <button className="account-button" onClick={() => setModal("account")} aria-label="Account">
              <Avatar name={currentUser?.name || "Platform Admin"} />
              <ChevronDown size={14} />
            </button>
          </div>
        </header>

        <main>
          <Routes>
            <Route path="/" element={<Navigate to="/platform" replace />} />
            <Route path="/platform" element={<PlatformDashboardSection notify={notify} />} />
            <Route path="/platform/businesses" element={<BusinessesListPage notify={notify} />} />
            <Route path="/platform/businesses/onboard" element={<BusinessOnboardingPage notify={notify} />} />
            <Route path="/platform/businesses/:id" element={<BusinessDetailsPage notify={notify} />} />
            <Route path="/platform/users" element={<PlatformUsersPage notify={notify} />} />
            <Route path="/platform/activity" element={<TenantActivityPage notify={notify} />} />
            <Route path="/platform/editions" element={<ProductEditionsPage notify={notify} />} />
            <Route path="/platform/editions/compare" element={<EditionComparisonPage notify={notify} />} />
            <Route path="/platform/editions/:editionKey" element={<EditionDetailPage notify={notify} />} />
            <Route path="/platform/modules" element={<ModulesFeaturesPage notify={notify} />} />
            <Route path="/platform/dependencies" element={<FeatureDependenciesPage notify={notify} />} />
            <Route path="/platform/page-builder" element={<PageMenuBuilderPage notify={notify} />} />
            <Route path="/platform/roles" element={<PlatformRolesPage notify={notify} />} />
            <Route path="/platform/subscriptions" element={<PlatformSubscriptionsPage notify={notify} />} />
            <Route path="/platform/usage" element={<PlatformUsagePage notify={notify} />} />
            <Route path="/platform/backups" element={<PlatformBackupsPage notify={notify} />} />
            <Route path="/platform/audit-logs" element={<PlatformAuditLogsPage notify={notify} />} />
            <Route path="/platform/settings" element={<PlatformSettingsPage notify={notify} />} />
            <Route
              path="*"
              element={<AccessDenied user={currentUser} resourceName="Tenant Operational Workspace (Restricted for Platform Admins)" />}
            />
          </Routes>

          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} /> AutoCare Platform Governance
            </span>
            <span>
              <i /> Multi-Tenant Control Plane · AutoCare ERP
            </span>
          </footer>
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button aria-label="Dismiss notification" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}

      {modal === "notifications" && (
        <Modal title="Platform Notifications" onClose={() => setModal("")}>
          <div className="form">
            {alerts.length === 0 ? (
              <p className="muted">All registered businesses and subscriptions are healthy.</p>
            ) : (
              alerts.map((a) => (
                <div key={a.id} style={{ padding: "10px", border: "1px solid var(--border)", borderRadius: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong>{a.name} ({a.code})</strong>
                    <div className="muted" style={{ fontSize: "11px" }}>Status: {a.status} · Subscription: {a.subscription_status}</div>
                  </div>
                  <Button variant="secondary" onClick={() => { setModal(""); navigate(`/platform/businesses/${a.id}`) }}>
                    Inspect
                  </Button>
                </div>
              ))
            )}
          </div>
        </Modal>
      )}

      {modal === "account" && (
        <Modal title="Platform Super Admin Account" onClose={() => setModal("")}>
          <div className="form">
            <div className="account-profile">
              <Avatar name={currentUser?.name || "Platform Super Admin"} />
              <div>
                <h3>{currentUser?.name || "Platform Super Admin"}</h3>
                <p>{currentUser?.email}</p>
                <Badge>Platform Super Admin</Badge>
              </div>
            </div>
            <Button variant="secondary" onClick={() => { setModal(""); navigate("/platform/settings") }}>
              Platform Settings
            </Button>
            <button
              type="button"
              className="w-full mt-3 py-2 px-4 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              onClick={signOut}
            >
              Sign Out
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
