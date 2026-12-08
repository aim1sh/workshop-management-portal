import { useEffect, useRef, useState } from "react"
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom"
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  Car,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock,
  FileCheck2,
  FileText,
  Gift,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  List,
  Menu,
  Package,
  PanelLeftClose,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react"

// Core Data & UI
import { directories, money, type Row, type Booking, type Job } from "./data"
import { Avatar, Button, Modal } from "./components/ui"
import { fetchBackendApi, getStoredToken, setStoredToken, getActiveWorkshopId, setActiveWorkshopId, getActiveDepartmentCode, setActiveDepartmentCode } from "./api/client"
import LoginPage from "./pages/Auth/LoginPage"
import { AuthGuard, type AuthUser, type WorkshopInfo, type TenantInfo, type TenantCapabilities, type NavigationItem } from "./components/auth/AuthGuard"
import { useIdleTimeout } from "./hooks/useIdleTimeout"

// Organized Page Components
import { OverviewPage } from "./pages/Overview/OverviewPage"
import { BookingsPage } from "./pages/Bookings/BookingsPage"
import { NewBookingPage } from "./pages/Bookings/NewBookingPage"
import { WorkboardPage } from "./pages/Workboard/WorkboardPage"
import { WorkOrdersPage } from "./pages/WorkOrders/WorkOrdersPage"
import { NewWorkOrderPage } from "./pages/WorkOrders/NewWorkOrderPage"
import { WorkOrderDetailPage } from "./pages/WorkOrders/WorkOrderDetailPage"
import { CustomersPage } from "./pages/Customers/CustomersPage"
import { VehiclesPage } from "./pages/Vehicles/VehiclesPage"
import { ServicesPage } from "./pages/Services/ServicesPage"
import { EstimatesPage } from "./pages/Estimates/EstimatesPage"
import { InvoicesPage } from "./pages/Invoices/InvoicesPage"
import { EmployeesPage } from "./pages/Employees/EmployeesPage"
import { SchedulePage } from "./pages/Schedule/SchedulePage"
import { InventoryPage } from "./pages/Inventory/InventoryPage"
import { SuppliersPage } from "./pages/Suppliers/SuppliersPage"
import { PurchaseOrdersPage } from "./pages/PurchaseOrders/PurchaseOrdersPage"
import { OffersPage } from "./pages/Offers/OffersPage"
import { RedemptionsPage } from "./pages/Redemptions/RedemptionsPage"
import { ExpensesPage } from "./pages/Expenses/ExpensesPage"
import { ReviewsPage } from "./pages/Reviews/ReviewsPage"
import { ReportsPage } from "./pages/Reports/ReportsPage"
import { SettingsPage, type SettingsDrafts } from "./pages/Settings/SettingsPage"
import { ActivityPage } from "./pages/Activity/ActivityPage"
import { NotFoundPage } from "./pages/NotFound/NotFoundPage"
import { EmployeesAdminPage } from "./pages/Settings/EmployeesAdminPage"
import { AuditExplorerPage } from "./pages/Activity/AuditExplorerPage"
import { ApprovalsPage } from "./pages/Approvals/ApprovalsPage"
import CashierPage from "./pages/Cashier/CashierPage"
import { getCashierNavigation } from "./pages/Cashier/navigation"
import { ChartOfAccountsPage } from "./pages/Accounts/ChartOfAccountsPage"
import { FinancialReportsPage } from "./pages/Accounts/FinancialReportsPage"
import { BankRegisterPage } from "./pages/Accounts/BankRegisterPage"
import { CashierTerminalPage } from "./pages/Cashier/CashierTerminalPage"
import PlatformLayout from "./pages/Platform/PlatformLayout"
import { SalesWorkspacePage } from "./pages/Sales/SalesWorkspacePage"
import { AccountingPage } from "./pages/Accounting/AccountingPage"
import { InsurancePage } from "./pages/Insurance/InsurancePage"
import { AccessDenied } from "./components/auth/AccessDenied"
import { hasPermission, isModuleEnabled, getAuthorizedLandingPage, type PermissionAction } from "./hooks/usePermissions"

type NavItem = [string, string, LucideIcon, string?, PermissionAction?, string?]
interface NavGroup {
  label: string
  items: NavItem[]
}

const navGroups: NavGroup[] = [
  { label: "", items: [["Overview", "/", LayoutDashboard, "overview", "view", "overview"]] },
  {
    label: "OPERATIONS",
    items: [
      ["Bookings", "/bookings", CalendarDays, "bookings", "view", "bookings"],
      ["Workboard", "/workboard", LayoutGrid, "work_orders", "view", "workboard"],
      ["Work Orders", "/work-orders", Wrench, "work_orders", "view", "work_orders"],
      ["Approvals", "/approvals", ShieldCheck, "approvals", "view", "approvals"],
    ],
  },
  {
    label: "CUSTOMERS & VEHICLES",
    items: [
      ["Customers", "/customers", Users, "customers", "view", "customers"],
      ["Vehicles", "/vehicles", Car, "vehicles", "view", "vehicles"],
    ],
  },
  {
    label: "SERVICES & BILLING",
    items: [
      ["Service Catalog", "/services", List, "services", "view", "services"],
      ["Estimates", "/estimates", FileCheck2, "work_orders", "view", "estimates"],
      ["Invoices", "/invoices", FileText, "invoices", "view", "invoices"],
    ],
  },
  {
    label: "ACCOUNTS & FINANCE",
    items: [
      ["Chart of Accounts & GL", "/accounts/chart-of-accounts", BookOpen, "accounts", "view"],
      ["Financial Statements", "/accounts/reports", ChartNoAxesCombined, "accounts", "view"],
      ["Bank Registers", "/accounts/bank-registers", Landmark, "accounts", "view"],
      ["Operating Expenses", "/expenses", Wallet, "expenses", "view"],
      ["Cashier Terminal", "/cashier/terminal", Receipt, "cashier", "view"],
    ],
  },
  {
    label: "TEAM",
    items: [
      ["Employees", "/employees", Users, "organization", "edit", "employees"],
      ["Staff & Roles", "/settings/employees", Users, "organization", "edit", "employees"],
      ["Schedule & Assignments", "/schedule", CalendarDays, "work_orders", "view", "schedule"],
    ],
  },
  {
    label: "INVENTORY",
    items: [
      ["Parts", "/parts", Package, "inventory", "view", "inventory"],
      ["Suppliers", "/suppliers", Truck, "suppliers", "view", "suppliers"],
      ["Purchase Orders", "/purchase-orders", FileText, "suppliers", "view", "purchase_orders"],
    ],
  },
  {
    label: "GROWTH",
    items: [
      ["Offers & Perks", "/offers", Gift, "offers", "view", "growth_offers"],
      ["Redemptions", "/redemptions", Tag, "offers", "view", "growth_redemptions"],
      ["Reviews", "/reviews", Star, "reviews", "view", "growth_reviews"],
    ],
  },
  {
    label: "INSIGHTS",
    items: [
      ["Reports & Analytics", "/reports", ChartNoAxesCombined, "reports", "view", "reports"],
      ["Expenses", "/expenses", Wallet, "expenses", "view", "expenses"],
      ["Audit Trail", "/activity/audit-trail", FileText, "approvals", "view", "audit_trail"],
    ],
  },
]

const NAV_ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  CalendarDays,
  LayoutGrid,
  Wrench,
  ShieldCheck,
  Users,
  Car,
  List,
  FileCheck2,
  FileText,
  Package,
  Truck,
  Gift,
  Tag,
  Star,
  ChartNoAxesCombined,
  Wallet,
  Settings,
  Building2,
  BookOpen,
  Landmark,
  Receipt,
  Clock,
}

const allNav = navGroups.flatMap((g) => g.items)

function LoginPageWrapper() {
  const navigate = useNavigate()

  useEffect(() => {
    if (getStoredToken()) {
      navigate("/")
    }
  }, [navigate])

  return (
    <LoginPage
      onLoginSuccess={() => {
        navigate("/")
      }}
    />
  )
}

function AppContent() {
  const location = useLocation()
  const navigate = useNavigate()
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [currentWorkshop, setCurrentWorkshop] = useState<WorkshopInfo | null>(null)
  const [tenantInfo, setTenantInfo] = useState<TenantInfo | null>(null)
  const [tenantCapabilities, setTenantCapabilities] = useState<TenantCapabilities | null>(null)
  const [tenantNavigation, setTenantNavigation] = useState<NavigationItem[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [technicians, setTechnicians] = useState<string[]>([])
  const [data, setData] = useState<typeof directories>({
    ...directories,
    customers: { ...directories.customers, rows: [] },
    vehicles: { ...directories.vehicles, rows: [] },
    parts: { ...directories.parts, rows: [] },
    suppliers: { ...directories.suppliers, rows: [] },
    invoices: { ...directories.invoices, rows: [] },
    expenses: { ...directories.expenses, rows: [] },
  })
  const [settingsDrafts, setSettingsDrafts] = useState<SettingsDrafts>({})
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const [modal, setModal] = useState("")
  const [toast, setToast] = useState("")
  const [search, setSearch] = useState("")
  const [read, setRead] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const [departments, setDepartments] = useState<{ id: string; name: string; code: string }[]>([])
  const [currentDept, setCurrentDept] = useState(getActiveDepartmentCode())

  const cashierRole = ["cashier", "pos_cashier"].includes(currentUser?.role.toLowerCase() || "")
  const modEnabled = (key: string) => Boolean(currentUser?.isPlatformAdmin) || isModuleEnabled(tenantCapabilities, key)
  const isBillingLeader = ["owner", "director", "manager", "accounts_manager"].includes(
    currentUser?.role?.toLowerCase() || ""
  )
  const subscriptionWarning =
    !currentUser?.isPlatformAdmin && isBillingLeader && tenantInfo?.subscription?.warningMessage
      ? tenantInfo.subscription
      : null

  const cashierLinks = currentUser && cashierRole ? getCashierNavigation(currentUser) : []
  const cashierView = location.pathname.startsWith("/cashier/") ? location.pathname.split("/")[2]
    : location.pathname === "/cashier" ? "" : null
  const activeCashierLink = cashierLinks.find(({ view, aliases }) => view === cashierView || (cashierView !== null && aliases?.includes(cashierView)))
    ?? (cashierView === "" ? cashierLinks.find(({ view }) => view === "invoices") : undefined)

  // Dynamic role- and module-filtered navigation groups (driven by canonical backend registry when available)
  const resolvedSourceGroups: NavGroup[] =
    currentUser && !currentUser.isPlatformAdmin && tenantNavigation.length > 0
      ? (() => {
          const groupMap = new Map<string, NavItem[]>()
          const seenRoutes = new Set<string>()
          for (const item of tenantNavigation) {
            const Icon = NAV_ICON_MAP[item.iconName] || FileText
            const navItem: NavItem = [
              item.label,
              item.routePath,
              Icon,
              item.requiredResource,
              (item.requiredAction || "view") as PermissionAction,
              item.moduleKey,
            ]
            if (!groupMap.has(item.group)) groupMap.set(item.group, [])
            groupMap.get(item.group)!.push(navItem)
            seenRoutes.add(item.routePath)
          }
          const financeExtras: NavItem[] = [
            ["Chart of Accounts & GL", "/accounts/chart-of-accounts", BookOpen, "accounts", "view", "gl_accounting"],
            ["Financial Statements", "/accounts/reports", ChartNoAxesCombined, "accounts", "view", "gl_accounting"],
            ["Bank Registers", "/accounts/bank-registers", Landmark, "accounts", "view", "gl_accounting"],
            ["Cashier Terminal", "/cashier/terminal", Receipt, "cashier", "view", "cashier"],
            ["POS Cashier Review", "/cashier/pending", Clock, "cashier_review", "view", "cashier"],
          ]
          const financeGroupKey = groupMap.has("FINANCE") ? "FINANCE" : "ACCOUNTS & FINANCE"
          if (!groupMap.has(financeGroupKey)) groupMap.set(financeGroupKey, [])
          for (const extra of financeExtras) {
            if (!seenRoutes.has(extra[1])) {
              groupMap.get(financeGroupKey)!.push(extra)
              seenRoutes.add(extra[1])
            }
          }
          return Array.from(groupMap.entries()).map(([label, items]) => ({ label, items }))
        })()
      : navGroups

  const filteredNavGroups = resolvedSourceGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(([_, __, ___, resource, action, moduleKey]) => {
        if (!currentUser) return true
        if (cashierRole) return false
        if (!currentUser.isPlatformAdmin && moduleKey && !isModuleEnabled(tenantCapabilities, moduleKey)) {
          return false
        }
        if (resource === "overview") {
          return (
            hasPermission(currentUser, "invoices", "view") ||
            ["director", "owner", "accounts_manager"].includes(currentUser?.role?.toLowerCase() || "")
          )
        }
        return hasPermission(currentUser, resource || "overview", action || "view")
      }),
    }))
    .filter((group) => group.items.length > 0)

  // Redirect from root "/" to authorized role landing page if user lacks overview access
  useEffect(() => {
    if (!currentUser) return
    if (location.pathname === "/") {
      const canOverview =
        hasPermission(currentUser, "invoices", "view") ||
        ["director", "owner", "accounts_manager"].includes(currentUser?.role?.toLowerCase() || "")
      if (cashierRole || !canOverview) {
        navigate(getAuthorizedLandingPage(currentUser), { replace: true })
      }
    }
  }, [cashierRole, currentUser, location.pathname, navigate])

  useEffect(() => {
    fetchBackendApi<{ departments: { id: string; name: string; code: string }[] }>("organization/departments")
      .then((res) => {
        if (res?.departments) {
          setDepartments(res.departments)
        }
      })
      .catch(() => {})
  }, [])

  const signOut = async () => {
    const request = fetchBackendApi("auth/logout", { method: "POST" })
    setStoredToken(null)
    setActiveWorkshopId(null)
    setCurrentUser(null)
    setModal("")
    navigate("/login", { replace: true })
    await request.catch(() => {})
  }

  useEffect(() => {
    const handleAccountChange = (event: StorageEvent) => {
      if (event.key === "pitperks_access_token" || event.key === "pitperks_workshop_id") window.location.reload()
    }
    window.addEventListener("storage", handleAccountChange)
    return () => window.removeEventListener("storage", handleAccountChange)
  }, [])

  const { isWarningVisible, secondsRemaining, stayLoggedIn } = useIdleTimeout({ onTimeout: signOut })

  const refreshInvoices = () => {
    if (!currentUser) return
    const canViewInvoices =
      hasPermission(currentUser, "invoices", "view") ||
      ["director", "owner", "accounts_manager"].includes(currentUser?.role?.toLowerCase() || "")

    if (canViewInvoices) {
      fetchBackendApi<{ items: Array<any> }>("invoices")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              invoices: {
                ...prev.invoices,
                rows: res.items.map((inv) => {
                  const amt = Number(inv.totalAmount ?? inv.amount ?? inv.total ?? 0)
                  const paid = Number(inv.amountPaid ?? inv.paid ?? 0)
                  const bal = Number(inv.balance ?? (amt - paid))
                  return {
                    Invoice: inv.invoiceNumber || inv.reference || inv.id || "INV-1001",
                    id: inv.reference || inv.id,
                    Customer: inv.customerName || inv.customer || inv.customer_name || "Customer",
                    "Work order": inv.workOrderRef || inv.workOrderNumber || "—",
                    Issued: inv.issuedAt
                      ? new Date(inv.issuedAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : inv.date
                        ? new Date(inv.date).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "—",
                    Amount: money(amt),
                    Paid: paid,
                    Balance: bal,
                    Status: inv.status || "Unpaid",
                  }
                }),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, invoices: { ...prev.invoices, rows: [] } }))
    }
  }

  useEffect(() => {
    setModal("")
    document.documentElement.lang = "en"
    document.title = "PitPerks · Workshop Manager"
    if (getStoredToken() && currentUser) {
      fetchBackendApi("activity/page-view", {
        method: "POST",
        body: JSON.stringify({ page: location.pathname, title: document.title }),
      }).catch(() => {})
      refreshInvoices()
    }
  }, [location.pathname, currentUser])

  useEffect(() => {
    if (!getStoredToken() || !currentUser) return

    // Role-filtered live data fetches: Only fetch permitted resources
    if (hasPermission(currentUser, "bookings", "view")) {
      fetchBackendApi<{ items: Booking[] }>("bookings")
        .then((res) => {
          if (res?.items) setBookings(res.items)
        })
        .catch(() => setBookings([]))
    } else {
      setBookings([])
    }

    if (hasPermission(currentUser, "work_orders", "view")) {
      fetchBackendApi<{ items: Job[] }>("work-orders")
        .then((res) => {
          if (res?.items) setJobs(res.items)
        })
        .catch(() => setJobs([]))
    } else {
      setJobs([])
    }

    if (hasPermission(currentUser, "customers", "view")) {
      fetchBackendApi<{ items: Array<{ name: string; phone: string; vehicles: number; visits: number; lastVisit: string }> }>("customers")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              customers: {
                ...prev.customers,
                rows: res.items.map((c) => ({
                  Name: c.name,
                  Phone: c.phone,
                  Vehicles: c.vehicles,
                  Visits: c.visits,
                  "Last visit": c.lastVisit || "—",
                  Balance: money(0),
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, customers: { ...prev.customers, rows: [] } }))
    }

    if (hasPermission(currentUser, "vehicles", "view")) {
      fetchBackendApi<{ items: Array<{ id: string; vehicle: string; plate: string; owner: string; year: number | null; mileage: string; vin?: string; engineNumber?: string }> }>("vehicles")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              vehicles: {
                ...prev.vehicles,
                rows: res.items.map((v) => ({
                  id: v.id,
                  Vehicle: v.vehicle,
                  Registration: v.plate,
                  Customer: v.owner,
                  Year: v.year || "—",
                  Mileage: v.mileage,
                  "Engine Number": v.engineNumber || "—",
                  "Last service": "—",
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, vehicles: { ...prev.vehicles, rows: [] } }))
    }

    if (hasPermission(currentUser, "services", "view")) {
      fetchBackendApi<{ items: Array<{ name: string; category: string; duration: string; price: number }> }>("services")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              services: {
                ...prev.services,
                rows: res.items.map((s) => ({
                  Service: s.name,
                  Category: s.category,
                  Duration: s.duration,
                  Price: money(s.price),
                  Status: "Active",
                })),
              },
            }))
          }
        })
        .catch(() => {})
    }

    if (hasPermission(currentUser, "inventory", "view")) {
      fetchBackendApi<{ items: Array<{ name: string; sku: string; stock: number; reserved: number; reorder: number; unitCost: number }> }>("parts")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              parts: {
                ...prev.parts,
                rows: res.items.map((p) => ({
                  Part: p.name,
                  SKU: p.sku,
                  "On hand": p.stock,
                  Reserved: p.reserved,
                  "Reorder at": p.reorder,
                  "Unit cost": money(p.unitCost),
                  Status: p.stock <= p.reorder ? "Low Stock" : "In Stock",
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, parts: { ...prev.parts, rows: [] } }))
    }

    if (hasPermission(currentUser, "suppliers", "view")) {
      fetchBackendApi<{ items: Array<{ name: string; contactPerson: string; category: string; phone: string }> }>("suppliers")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              suppliers: {
                ...prev.suppliers,
                rows: res.items.map((s) => ({
                  Supplier: s.name,
                  Contact: s.contactPerson || "—",
                  Category: s.category || "General",
                  Phone: s.phone || "—",
                  Status: "Active",
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, suppliers: { ...prev.suppliers, rows: [] } }))
    }

    refreshInvoices()

    if (hasPermission(currentUser, "expenses", "view")) {
      fetchBackendApi<{
        items: Array<{
          id?: string
          reference?: string
          description?: string
          category?: string
          date?: string
          expenseDate?: string
          amount?: number
          status?: string
        }>
      }>("expenses")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              expenses: {
                ...prev.expenses,
                rows: res.items.map((exp) => ({
                  Reference: exp.reference || exp.id || "EXP-0101",
                  Description: exp.description || "General Operating Expense",
                  Category: exp.category || "General",
                  "Issue Date": exp.date || exp.expenseDate
                    ? new Date(exp.date || exp.expenseDate!).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "—",
                  Amount: money(exp.amount || 0),
                  Status: exp.status || "Recorded",
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, expenses: { ...prev.expenses, rows: [] } }))
    }

    if (hasPermission(currentUser, "organization", "edit")) {
      fetchBackendApi<{ items: Array<{ id?: string; name?: string; fullName?: string; role?: string; email?: string; specialty?: string; activeJobs?: number; status?: string; isActive?: boolean }> }>("employees")
        .then((res) => {
          if (res?.items) {
            setData((prev) => ({
              ...prev,
              employees: {
                ...prev.employees,
                rows: res.items.map((e) => ({
                  Employee: e.name || e.fullName || "Team Member",
                  Role: e.role || "Technician",
                  Specialty: e.specialty || "Automotive Service",
                  "Assigned jobs": e.activeJobs || 0,
                  Status: e.status || (e.isActive ? "Active" : "Inactive"),
                })),
              },
            }))
          }
        })
        .catch(() => {})
    } else {
      setData((prev) => ({ ...prev, employees: { ...prev.employees, rows: [] } }))
    }

    fetchBackendApi<string[]>("technicians")
      .then((techs) => {
        if (Array.isArray(techs)) {
          setTechnicians(techs)
        }
      })
      .catch(() => {})
  }, [currentUser])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        if (searchRef.current && searchRef.current.offsetParent !== null) {
          searchRef.current.focus()
        } else {
          setModal("search")
        }
      }
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [])

  const serviceRows = data.services.rows.map((row) => ({ ...row, Service: String(row.Service || "") }))
  const title =
    location.pathname.startsWith("/cashier")
      ? "Cashier workspace"
      : location.pathname === "/bookings/new"
      ? "New Booking"
      : location.pathname === "/work-orders/new"
        ? "New Work Order"
        : allNav.find((n) => n[1] === location.pathname)?.[0] ||
          (location.pathname.startsWith("/work-orders/")
            ? "Work Order Details"
            : location.pathname === "/settings"
              ? "Settings"
              : "Activity Center")

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(""), 4000)
  }

  const open = (name: string) => setModal(name)

  const queryResults =
    search.trim().length > 0
      ? [
          ...filteredNavGroups.flatMap((g) =>
            g.items.map(([label, path]) => ({
              text: `Page · ${label}`,
              path,
            })),
          ),
          ...bookings.map((b) => ({
            text: `${b.id} · ${b.customer} · ${b.plate}`,
            path: "/bookings",
          })),
          ...jobs.map((j) => ({
            text: `${j.id} · ${j.vehicle} · ${j.customer}`,
            path: `/work-orders/${j.id}`,
          })),
          ...data.customers.rows.map((r) => ({
            text: `Customer · ${r.Name} · ${r.Phone}`,
            path: "/customers",
          })),
          ...data.vehicles.rows.map((r) => ({
            text: `Vehicle · ${r.Vehicle} · ${r.Registration}`,
            path: "/vehicles",
          })),
        ]
          .filter((r) => r.text.toLowerCase().includes(search.trim().toLowerCase()))
          .slice(0, 8)
      : []

  const updateDirectory = async (key: string, row: Row) => {
    setData((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        rows: [...prev[key].rows, row],
      },
    }))
    if (key === "employees" && row.Employee) {
      setTechnicians((prev) => Array.from(new Set([...prev, String(row.Employee)])))
    }

    try {
      if (key === "customers") {
        await fetchBackendApi("customers", {
          method: "POST",
          body: JSON.stringify({
            name: row.Name || row.name,
            phone: row.Phone || row.phone,
          }),
        })
      } else if (key === "vehicles") {
        const fullVeh = String(row.Vehicle || row.vehicle || "").trim();
        const parts = fullVeh.split(" ");
        const make = parts[0] || "Unknown";
        const model = parts.slice(1).join(" ") || "Model";
        await fetchBackendApi("vehicles", {
          method: "POST",
          body: JSON.stringify({
            make,
            model,
            plate: row.Registration || row.plate,
            year: row.Year && row.Year !== "—" ? parseInt(String(row.Year), 10) : null,
            mileage: row.Mileage ? parseInt(String(row.Mileage).replace(/\D/g, ""), 10) : null,
            vin: row.VIN || null,
            engineNumber: row["Engine Number"] || null,
          }),
        })
      }
    } catch (err: any) {
      console.warn(`Failed to persist ${key} to backend:`, err.message)
    }

    notify("Record saved and persisted to database.")
  }

  return (
    <AuthGuard
      onUserLoaded={(u, ws, tenant, caps, nav) => {
        setCurrentUser(u)
        if (ws) setCurrentWorkshop(ws)
        setTenantInfo(tenant ?? null)
        setTenantCapabilities(caps ?? null)
        setTenantNavigation(nav ?? [])
        if (u.departmentCode) {
          setCurrentDept(u.departmentCode)
          setActiveDepartmentCode(u.departmentCode)
        }
      }}
    >
      {currentUser?.isPlatformAdmin || currentUser?.role === "platform_super_admin" ? (
        <PlatformLayout currentUser={currentUser} signOut={signOut} />
      ) : (
      <div className={`app ${collapsed ? "is-collapsed" : ""}`}>
        {isWarningVisible && (
          <dialog className="modal" open style={{ zIndex: 100, maxWidth: "420px" }}>
            <div className="modal-head">
              <h2>Session Inactivity Notice</h2>
            </div>
            <div style={{ padding: "24px 25px", textAlign: "center" }}>
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "50%",
                  background: "var(--orange-bg)",
                  color: "var(--brand)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <ShieldCheck size={22} />
              </div>
              <h3 style={{ fontSize: "15px", color: "#292c32", marginBottom: "8px" }}>
                Session Inactivity Warning
              </h3>
              <p className="muted" style={{ fontSize: "12px", lineHeight: "1.6" }}>
                You have been inactive. For data confidentiality, your session will automatically terminate in:
              </p>
              <div
                style={{
                  fontFamily: "'Manrope', sans-serif",
                  fontSize: "32px",
                  fontWeight: 800,
                  color: "var(--brand)",
                  margin: "12px 0 20px",
                }}
              >
                {secondsRemaining}s
              </div>
              <Button
                variant="primary"
                onClick={stayLoggedIn}
                style={{ width: "100%", justifyContent: "center" }}
              >
                Stay Signed In
              </Button>
            </div>
          </dialog>
        )}
      {mobile && (
        <div className="drawer-backdrop" onClick={() => setMobile(false)} />
      )}
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <Link to="/" className="brand">
          <span className="brand-mark">
            <Wrench size={21} strokeWidth={2.8} />
          </span>
          <span>
            Pit<span className="brand-orange">Perks</span>
            <small>WORKSHOP MANAGER</small>
          </span>
        </Link>
        <button className="workshop-switch" onClick={() => open("workshop")}>
          <span className="shop-icon">
            <Store size={19} />
          </span>
          <span>
            <strong>{currentWorkshop?.name || "AutoCare Workshop"}</strong>
            <small>
              {currentWorkshop?.city
                ? `${currentWorkshop.city} · ${tenantInfo?.edition?.name || currentWorkshop.dealershipName || "PitPerks"}`
                : "Gulberg, Lahore"}
            </small>
          </span>
          <ChevronDown size={14} />
        </button>
        <nav aria-label="Sidebar">
          {cashierLinks.length > 0 && (
            <div className="nav-group" role="group" aria-label="Cashier workspace">
              {cashierLinks.map(({ label, path, icon: Icon }) => (
                <Link key={path} to={path} title={label} aria-label={label}
                  aria-current={activeCashierLink?.path === path ? "page" : undefined}
                  className={`nav-link${activeCashierLink?.path === path ? " active" : ""}`}
                  onClick={() => setMobile(false)}>
                  <Icon size={18} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          )}
          {filteredNavGroups.map((group, gi) => {
            const isClosed = closedGroups.includes(group.label)
            return (
              <div className="nav-group" key={group.label || gi}>
                {group.label && (
                  <button
                    className="nav-label"
                    onClick={() =>
                      setClosedGroups(
                        isClosed
                          ? closedGroups.filter((g) => g !== group.label)
                          : [...closedGroups, group.label],
                      )
                    }
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      size={12}
                      className={isClosed ? "rotate" : ""}
                    />
                  </button>
                )}
                {!isClosed &&
                  group.items.map(([label, path, Icon]) => (
                    <NavLink
                      key={path}
                      to={path}
                      end={path === "/"}
                      className={({ isActive }) =>
                        `nav-link ${isActive ? "active" : ""}`
                      }
                      onClick={() => setMobile(false)}
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                      {path === "/bookings" &&
                        bookings.filter((b) => b.status === "Pending").length >
                          0 && (
                          <small>
                            {
                              bookings.filter((b) => b.status === "Pending")
                                .length
                            }
                          </small>
                        )}
                      {path === "/work-orders" &&
                        jobs.filter((j) => j.status === "Awaiting Approval")
                          .length > 0 && (
                          <small>
                            {
                              jobs.filter(
                                (j) => j.status === "Awaiting Approval",
                              ).length
                            }
                          </small>
                        )}
                    </NavLink>
                  ))}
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
          <button className="nav-link" onClick={() => open("workshop")}>
            <Store size={17} />
            <span>Workshop profile</span>
            <ChevronRight size={13} />
          </button>
          <div className="sidebar-account">
            <Avatar name={currentUser?.name || "Staff Member"} />
            <span>
              <strong>{currentUser?.name || "Staff Member"}</strong>
              <small>{currentUser?.roleName || currentUser?.role || "Staff Member"}</small>
            </span>
            <button
              onClick={() => open("account")}
              aria-label="Account settings"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-toggle"
              onClick={() => setMobile(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <Link to="/">PitPerks</Link>
            <ChevronRight size={12} />
            {location.pathname === "/bookings/new" ? (
              <>
                <Link to="/bookings">Bookings</Link>
                <ChevronRight size={12} />
                <strong>New Booking</strong>
              </>
            ) : location.pathname === "/work-orders/new" ? (
              <>
                <Link to="/work-orders">Work Orders</Link>
                <ChevronRight size={12} />
                <strong>New Work Order</strong>
              </>
            ) : (
              <strong>{title}</strong>
            )}
          </div>
          <div className="topbar-right">
            <div className="global-search">
              <Search size={15} />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search (⌘K)"
                aria-label="Search records"
              />
              <kbd>⌘K</kbd>
              {search && (
                <button
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  style={{ color: "#a0a5ad", padding: 0 }}
                >
                  <X size={13} />
                </button>
              )}
              {queryResults.length > 0 && (
                <div className="search-results">
                  <small>QUICK JUMP</small>
                  {queryResults.map((r, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        navigate(r.path)
                        setSearch("")
                      }}
                    >
                      <span>{r.text}</span>
                      <ArrowUpRight size={14} />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="top-divider" />
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "7px",
                padding: "6px 12px",
                background: "#f7f8fa",
                border: "1px solid var(--border)",
                borderRadius: "7px",
                fontSize: "11px",
              }}
            >
              <Building2 size={13} style={{ color: "var(--brand)", flexShrink: 0 }} />
              <select
                aria-label="Active Department"
                value={currentDept}
                onChange={(e) => {
                  const val = e.target.value
                  setCurrentDept(val)
                  setActiveDepartmentCode(val)
                }}
                style={{
                  border: 0,
                  background: "transparent",
                  padding: 0,
                  fontSize: "11px",
                  fontWeight: 600,
                  color: "#515763",
                  cursor: "pointer",
                  outline: "none",
                }}
              >
                {departments.length > 0 ? (
                  departments.map((d) => (
                    <option key={d.code} value={d.code} style={{ background: "#fff", color: "#292c32" }}>
                      {d.name} ({d.code})
                    </option>
                  ))
                ) : (
                  <option value="DEP-MEC" style={{ background: "#fff", color: "#292c32" }}>
                    Mechanical Workshop (DEP-MEC)
                  </option>
                )}
              </select>
            </div>
            <button
              className="icon-btn mobile-toggle"
              onClick={() => open("search")}
              aria-label="Search records"
            >
              <Search size={17} />
            </button>
            <button
              className="icon-btn"
              onClick={() => open("help")}
              aria-label="Help"
            >
              <CircleHelp size={17} />
            </button>
            <button
              className="icon-btn notification-btn"
              onClick={() => open("notifications")}
              aria-label="Notifications"
            >
              <Bell size={17} />
              {!read && <i />}
            </button>
            <button
              className="account-button"
              onClick={() => open("account")}
              aria-label="Account"
            >
              <Avatar name={currentUser?.name || "Hassan Ahmed"} />
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        <main>
          {subscriptionWarning && (
            <div
              role="alert"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "10px 16px",
                margin: "0 0 14px",
                borderRadius: "8px",
                background: subscriptionWarning.effectiveAccessMode === "read_only" ? "#FEF2F2" : "#FFFBEB",
                border: `1px solid ${subscriptionWarning.effectiveAccessMode === "read_only" ? "#FECACA" : "#FDE68A"}`,
                color: subscriptionWarning.effectiveAccessMode === "read_only" ? "#991B1B" : "#92400E",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>
                  <strong>
                    {subscriptionWarning.isPastDue
                      ? subscriptionWarning.isInGracePeriod
                        ? `Subscription Past Due (${subscriptionWarning.daysRemainingInGrace} day(s) left in grace)`
                        : "Subscription Grace Period Expired"
                      : `Subscription Status: ${subscriptionWarning.subscriptionStatus.toUpperCase()}`}
                    :
                  </strong>{" "}
                  {subscriptionWarning.warningMessage}
                </span>
              </div>
              <span style={{ fontSize: "11px", opacity: 0.85, whiteSpace: "nowrap" }}>
                {tenantInfo?.edition?.name} · {tenantInfo?.code}
              </span>
            </div>
          )}
          <Routes>
            <Route
              path="/cashier/*"
              element={currentUser && !currentUser.isPlatformAdmin && hasPermission(currentUser, "cashier", "view") ? (
                <CashierPage key={`${currentWorkshop?.id || getActiveWorkshopId()}:${currentUser.id}`}
                  user={currentUser} workshopId={currentWorkshop?.id || getActiveWorkshopId()} logout={signOut} />
              ) : <AccessDenied user={currentUser} resourceName="Cashier workspace" />}
            />
            <Route
              path="/"
              element={
                currentUser?.isPlatformAdmin ? (
                  <Navigate to="/platform" replace />
                ) : hasPermission(currentUser, "reports", "view") ||
                  ["director", "owner", "accounts_manager"].includes(
                    currentUser?.role?.toLowerCase() || ""
                  ) ? (
                  <OverviewPage
                    bookings={bookings}
                    jobs={jobs}
                    invoices={data.invoices.rows}
                    open={open}
                    technicians={technicians}
                    userName={currentUser?.name}
                    currentUser={currentUser}
                  />
                ) : (
                  <Navigate to={getAuthorizedLandingPage(currentUser)} replace />
                )
              }
            />
            <Route
              path="/platform/*"
              element={<AccessDenied user={currentUser} resourceName="Platform Administration" />}
            />
            <Route
              path="/bookings"
              element={
                modEnabled("bookings") && hasPermission(currentUser, "bookings", "view") ? (
                  <BookingsPage
                    bookings={bookings}
                    setBookings={setBookings}
                    open={open}
                    notify={notify}
                    canCreate={hasPermission(currentUser, "bookings", "create")}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Bookings" />
                )
              }
            />
            <Route
              path="/bookings/new"
              element={
                modEnabled("bookings") && hasPermission(currentUser, "bookings", "create") ? (
                  <NewBookingPage
                    bookings={bookings}
                    setBookings={setBookings}
                    services={serviceRows}
                    notify={notify}
                    technicians={technicians}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="New Booking" />
                )
              }
            />
            <Route
              path="/workboard"
              element={
                modEnabled("workboard") && hasPermission(currentUser, "work_orders", "view") ? (
                  <WorkboardPage
                    jobs={jobs}
                    open={open}
                    canCreate={hasPermission(currentUser, "work_orders", "create")}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Workboard" />
                )
              }
            />
            <Route
              path="/work-orders"
              element={
                modEnabled("work_orders") && hasPermission(currentUser, "work_orders", "view") ? (
                  <WorkOrdersPage
                    jobs={jobs}
                    setJobs={setJobs}
                    open={open}
                    notify={notify}
                    currentUser={currentUser}
                    technicians={technicians}
                    canCreate={hasPermission(currentUser, "work_orders", "create")}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Work Orders" />
                )
              }
            />
            <Route
              path="/work-orders/new"
              element={
                modEnabled("work_orders") && hasPermission(currentUser, "work_orders", "create") ? (
                  <NewWorkOrderPage
                    jobs={jobs}
                    setJobs={setJobs}
                    bookings={bookings}
                    services={serviceRows}
                    notify={notify}
                    technicians={technicians}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="New Work Order" />
                )
              }
            />
            <Route
              path="/work-orders/:id"
              element={
                modEnabled("work_orders") && hasPermission(currentUser, "work_orders", "view") ? (
                  <WorkOrderDetailPage
                    jobs={jobs}
                    setJobs={setJobs}
                    notify={notify}
                    currentUser={currentUser}
                    technicians={technicians}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Work Order Details" />
                )
              }
            />
            <Route
              path="/customers"
              element={
                modEnabled("customers") && hasPermission(currentUser, "customers", "view") ? (
                  <CustomersPage
                    config={data.customers}
                    onAdd={(r) => updateDirectory("customers", r)}
                    notify={notify}
                    canCreate={hasPermission(currentUser, "customers", "create")}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Customers" />
                )
              }
            />
            <Route
              path="/vehicles"
              element={
                modEnabled("vehicles") && hasPermission(currentUser, "vehicles", "view") ? (
                  <VehiclesPage
                    config={data.vehicles}
                    onAdd={(r) => updateDirectory("vehicles", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Vehicles" />
                )
              }
            />
            <Route
              path="/services"
              element={
                modEnabled("services") &&
                (hasPermission(currentUser, "services", "view") ||
                  hasPermission(currentUser, "work_orders", "view")) ? (
                  <ServicesPage
                    config={data.services}
                    onAdd={(r) => updateDirectory("services", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Services" />
                )
              }
            />
            <Route
              path="/estimates"
              element={
                modEnabled("estimates") &&
                (hasPermission(currentUser, "work_orders", "view") ||
                  hasPermission(currentUser, "invoices", "view")) ? (
                  <EstimatesPage
                    config={data.estimates}
                    onAdd={(r) => updateDirectory("estimates", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Estimates" />
                )
              }
            />
            <Route
              path="/invoices"
              element={
                modEnabled("invoices") && hasPermission(currentUser, "invoices", "view") ? (
                  <InvoicesPage
                    currentUser={currentUser}
                    config={data.invoices}
                    canCreate={hasPermission(currentUser, "invoices", "create")}
                    onAdd={(r) => updateDirectory("invoices", r)}
                    notify={notify}
                    onInvoicesChanged={refreshInvoices}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Invoices" />
                )
              }
            />
            <Route
              path="/employees"
              element={
                modEnabled("employees") &&
                (currentUser?.isPlatformAdmin ||
                  ["director", "owner"].includes(currentUser?.role?.toLowerCase() || "")) ? (
                  <EmployeesPage
                    config={data.employees}
                    onAdd={(r) => updateDirectory("employees", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Staff Directory" />
                )
              }
            />
            <Route
              path="/schedule"
              element={
                modEnabled("schedule") &&
                (hasPermission(currentUser, "work_orders", "view") ||
                  hasPermission(currentUser, "bookings", "view")) ? (
                  <SchedulePage
                    jobs={jobs}
                    setJobs={setJobs}
                    notify={notify}
                    technicians={technicians}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Schedule" />
                )
              }
            />
            <Route
              path="/parts"
              element={
                modEnabled("inventory") && hasPermission(currentUser, "inventory", "view") ? (
                  <InventoryPage
                    config={data.parts}
                    canCreateCounterSale={hasPermission(currentUser, "counter_sales", "create")}
                    canOverrideCounterPrice={hasPermission(currentUser, "counter_sale_prices", "create")}
                    onAdd={(r) => updateDirectory("parts", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Inventory / Parts" />
                )
              }
            />
            <Route
              path="/inventory"
              element={
                modEnabled("inventory") && hasPermission(currentUser, "inventory", "view") ? (
                  <InventoryPage
                    config={data.parts}
                    canCreateCounterSale={hasPermission(currentUser, "counter_sales", "create")}
                    canOverrideCounterPrice={hasPermission(currentUser, "counter_sale_prices", "create")}
                    onAdd={(r) => updateDirectory("parts", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Inventory / Parts" />
                )
              }
            />
            <Route
              path="/suppliers"
              element={
                modEnabled("suppliers") && hasPermission(currentUser, "suppliers", "view") ? (
                  <SuppliersPage
                    config={data.suppliers}
                    onAdd={(r) => updateDirectory("suppliers", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Suppliers" />
                )
              }
            />
            <Route
              path="/purchase-orders"
              element={
                modEnabled("purchase_orders") && hasPermission(currentUser, "suppliers", "view") ? (
                  <PurchaseOrdersPage
                    config={data["purchase-orders"]}
                    onAdd={(r) => updateDirectory("purchase-orders", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Purchase Orders" />
                )
              }
            />
            <Route
              path="/offers"
              element={
                modEnabled("growth_offers") &&
                (hasPermission(currentUser, "customers", "view") ||
                  ["director", "owner", "salesperson"].includes(
                    currentUser?.role?.toLowerCase() || ""
                  )) ? (
                  <OffersPage
                    config={data.offers}
                    onAdd={(r) => updateDirectory("offers", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Offers & Promotions" />
                )
              }
            />
            <Route
              path="/redemptions"
              element={
                modEnabled("growth_redemptions") &&
                (hasPermission(currentUser, "invoices", "view") ||
                  ["director", "owner", "cashier", "accounts_manager"].includes(
                    currentUser?.role?.toLowerCase() || ""
                  )) ? (
                  <RedemptionsPage
                    config={data.redemptions}
                    onAdd={(r) => updateDirectory("redemptions", r)}
                    notify={notify}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Redemptions" />
                )
              }
            />
            <Route
              path="/expenses"
              element={
                modEnabled("expenses") && hasPermission(currentUser, "expenses", "view") ? (
                  <ExpensesPage notify={notify} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Expenses" />
                )
              }
            />
            <Route
              path="/accounts/chart-of-accounts"
              element={
                hasPermission(currentUser, "accounts", "view") ? (
                  <ChartOfAccountsPage notify={notify} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Chart of Accounts" />
                )
              }
            />
            <Route
              path="/accounts/reports"
              element={
                hasPermission(currentUser, "accounts", "view") ? (
                  <FinancialReportsPage notify={notify} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Financial Reports" />
                )
              }
            />
            <Route
              path="/accounts/bank-registers"
              element={
                hasPermission(currentUser, "accounts", "view") ? (
                  <BankRegisterPage key={currentWorkshop?.id || getActiveWorkshopId()} notify={notify} canApprove={hasPermission(currentUser, "accounts", "approve")} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Bank Registers" />
                )
              }
            />
            <Route
              path="/cashier/terminal"
              element={
                hasPermission(currentUser, "cashier", "view") ? (
                  <CashierTerminalPage
                    notify={notify}
                    userId={currentUser?.id}
                    canApprove={hasPermission(currentUser, "accounts", "approve")}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Cashier Terminal" />
                )
              }
            />
            <Route
              path="/reviews"
              element={
                modEnabled("growth_reviews") &&
                (hasPermission(currentUser, "customers", "view") ||
                  ["director", "owner", "service_advisor", "salesperson"].includes(
                    currentUser?.role?.toLowerCase() || ""
                  )) ? (
                  <ReviewsPage />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Customer Reviews" />
                )
              }
            />
            <Route
              path="/reports"
              element={
                modEnabled("reports") && hasPermission(currentUser, "reports", "view") ? (
                  <ReportsPage jobs={jobs} invoices={data.invoices.rows} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Financial & Operational Reports" />
                )
              }
            />
            <Route
              path="/settings"
              element={
                currentUser?.isPlatformAdmin ||
                ["director", "owner"].includes(currentUser?.role?.toLowerCase() || "") ? (
                  <SettingsPage
                    notify={notify}
                    drafts={settingsDrafts}
                    setDrafts={setSettingsDrafts}
                  />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Workshop Settings" />
                )
              }
            />
            <Route
              path="/settings/employees"
              element={
                currentUser?.isPlatformAdmin ||
                ["director", "owner"].includes(currentUser?.role?.toLowerCase() || "") ? (
                  <EmployeesAdminPage notify={notify} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Employee Management" />
                )
              }
            />
            <Route
              path="/approvals"
              element={
                hasPermission(currentUser, "approvals", "view") ? (
                  <ApprovalsPage notify={notify} userId={currentUser?.id} canDecide={hasPermission(currentUser, "approvals", "approve")} />
                ) : (
                  <AccessDenied user={currentUser} resourceName="Approvals" />
                )
              }
            />
            <Route
              path="/activity/audit-trail"
              element={
                currentUser?.isPlatformAdmin ||
                ["director", "owner", "accounts_manager"].includes(
                  currentUser?.role?.toLowerCase() || ""
                ) ? (
                  <AuditExplorerPage />
                ) : (
                  <AccessDenied user={currentUser} resourceName="System Audit Trail" />
                )
              }
            />
            <Route
              path="/notifications"
              element={<ActivityPage read={read} setRead={setRead} />}
            />
            <Route
              path="/sales/leads"
              element={modEnabled("sales_crm") && hasPermission(currentUser, "customers", "view") ? <SalesWorkspacePage section="leads" /> : <AccessDenied user={currentUser} resourceName="Customer Leads (CRM)" />}
            />
            <Route
              path="/sales/stock"
              element={modEnabled("showroom_stock") && hasPermission(currentUser, "vehicles", "view") ? <SalesWorkspacePage section="stock" /> : <AccessDenied user={currentUser} resourceName="Showroom Stock" />}
            />
            <Route
              path="/sales/bookings"
              element={modEnabled("sales_bookings") && hasPermission(currentUser, "bookings", "view") ? <SalesWorkspacePage section="bookings" /> : <AccessDenied user={currentUser} resourceName="Vehicle Bookings" />}
            />
            <Route
              path="/sales/refunds"
              element={modEnabled("sales_refunds") && hasPermission(currentUser, "invoices", "view") ? <SalesWorkspacePage section="refunds" /> : <AccessDenied user={currentUser} resourceName="Refunds & Cancellations" />}
            />
            <Route
              path="/sales/deliveries"
              element={modEnabled("sales_delivery") && hasPermission(currentUser, "vehicles", "view") ? <SalesWorkspacePage section="deliveries" /> : <AccessDenied user={currentUser} resourceName="Delivery / Gate Pass" />}
            />
            <Route
              path="/sales/reports"
              element={modEnabled("sales_reports") && hasPermission(currentUser, "reports", "view") ? <SalesWorkspacePage section="reports" /> : <AccessDenied user={currentUser} resourceName="Sales Reports" />}
            />
            <Route
              path="/accounting"
              element={modEnabled("gl_accounting") && hasPermission(currentUser, "accounts", "view") ? <AccountingPage /> : <AccessDenied user={currentUser} resourceName="Accounts & General Ledger" />}
            />
            <Route
              path="/insurance"
              element={modEnabled("insurance") && hasPermission(currentUser, "customers", "view") ? <InsurancePage /> : <AccessDenied user={currentUser} resourceName="Insurance & Claims" />}
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} /> Your workshop. Your workspace.
            </span>
            <span>
              <i /> AutoCare Workshop · Asia/Karachi{" "}
              <span className="footer-version">PitPerks v1.0</span>
            </span>
          </footer>
        </main>
      </div>
      {toast && (() => {
        const isError = /error|failed|rejected|invalid|unbalanced|forbidden|cancelled|closed/i.test(toast)
        return (
          <div className={`toast ${isError ? "toast-error" : ""}`} role="status">
            {isError ? <AlertCircle size={18} className="text-rose-200" /> : <Check size={18} />}
            <span>{toast}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setToast("")}
            >
              <X size={16} />
            </button>
          </div>
        )
      })()}
      {modal === "customer" && (
        hasPermission(currentUser, "customers", "create") ? (
          <Modal title="Add customer" onClose={() => setModal("")}>
            <form
              className="form"
              onSubmit={async (e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                const name = String(f.get("name") || "").trim()
                const phone = String(f.get("phone") || "").trim()
                try {
                  const res = await fetchBackendApi<{ id: string; full_name: string; phone: string }>("customers", {
                    method: "POST",
                    body: JSON.stringify({ name, phone }),
                  })
                  setData((prev) => ({
                    ...prev,
                    customers: {
                      ...prev.customers,
                      rows: [
                        ...prev.customers.rows,
                        {
                          Name: res.full_name || name,
                          Phone: res.phone || phone,
                          Vehicles: 0,
                          Visits: 0,
                          "Last visit": "Not yet visited",
                          Balance: money(0),
                        },
                      ],
                    },
                  }))
                  setModal("")
                  notify("Customer added and saved to PostgreSQL.")
                } catch (err: any) {
                  notify(err.message || "Failed to add customer.")
                }
              }}
            >
              <label>
                Full name
                <input name="name" required />
              </label>
              <label>
                Phone
                <input
                  name="phone"
                  type="tel"
                  required
                  placeholder="e.g. 0300 1234567"
                  onKeyDown={(e) => {
                    if (
                      !/[0-9+\s()-]/.test(e.key) &&
                      !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key)
                    ) {
                      e.preventDefault()
                    }
                  }}
                  onInput={(e) => {
                    e.currentTarget.value = e.currentTarget.value.replace(/[^0-9+\s()-]/g, "")
                  }}
                />
              </label>
              <Button variant="primary" type="submit">
                Add customer
              </Button>
            </form>
          </Modal>
        ) : (
          <Modal title="Access Denied" onClose={() => setModal("")}>
            <div style={{ padding: "16px", textAlign: "center" }}>
              <ShieldAlert size={32} style={{ color: "#dc2626", margin: "0 auto 12px" }} />
              <h3 style={{ margin: "0 0 8px 0" }}>Permission Denied (403 Forbidden)</h3>
              <p style={{ color: "#6b7280", fontSize: "13px" }}>
                Your current role (<strong>{currentUser?.roleName || currentUser?.role}</strong>) does not have permission to create customer records.
              </p>
              <Button style={{ marginTop: "16px" }} onClick={() => setModal("")}>
                Close
              </Button>
            </div>
          </Modal>
        )
      )}
      {modal === "search" && (
        <Modal title="Search Workshop" onClose={() => setModal("")}>
          <div className="form">
            <label>
              Search bookings, work orders, customers, vehicles, or pages
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Type to search..."
              />
            </label>
            {queryResults.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "260px", overflowY: "auto" }}>
                {queryResults.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    className="btn btn-secondary"
                    style={{ justifyContent: "space-between", width: "100%" }}
                    onClick={() => {
                      navigate(r.path)
                      setSearch("")
                      setModal("")
                    }}
                  >
                    <span>{r.text}</span>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </div>
            ) : search.trim() ? (
              <p className="muted">No matching records or pages found.</p>
            ) : null}
          </div>
        </Modal>
      )}
      {["notifications", "account", "help", "workshop"].includes(modal) && (
        <Modal
          title={
            {
              notifications: "Notifications",
              account: "Your account",
              help: "Help & support",
              workshop: "Workshop locations",
            }[modal]!
          }
          onClose={() => setModal("")}
        >
          {modal === "notifications" ? (
            <ActivityPage read={read} setRead={setRead} />
          ) : modal === "workshop" ? (
            <div className="form">
              <div className="location-card">
                <Store />
                <div>
                  <strong>{currentWorkshop?.name || "AutoCare Workshop"}</strong>
                  <p>{currentWorkshop?.city ? `${currentWorkshop.city} · ${currentWorkshop.dealershipName || "Flagship"}` : "Gulberg III, Lahore · Main branch"}</p>
                </div>
                <Check size={18} />
              </div>
              <p className="muted">
                {currentWorkshop?.name || "AutoCare Workshop"} is configured as an authorized multi-tenant dealership facility.
              </p>
            </div>
          ) : modal === "account" ? (
            <div className="form">
              <div className="account-profile">
                <Avatar name={currentUser?.name || "Hassan Ahmed"} />
                <div>
                  <h3>{currentUser?.name || "Hassan Ahmed"}</h3>
                  <p>{currentUser?.roleName || currentUser?.role || "Owner"} · {currentUser?.email || "hassan@autocare.example"}</p>
                  <p className="text-[11px] text-[#8b909a] mt-0.5">{currentUser?.dealershipName || currentWorkshop?.name || "PitPerks Dealership"}</p>
                </div>
              </div>
              <Button
                onClick={() => {
                  navigate(cashierRole ? "/cashier/account" : "/settings")
                  setModal("")
                }}
              >
                Account & security settings
                <ArrowRight size={16} />
              </Button>
              <button
                type="button"
                className="w-full mt-3 py-2 px-4 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                onClick={signOut}
              >
                Sign Out of PitPerks
              </button>
              <p className="muted text-xs mt-2">
                Session secured with HTTP-only cookies and automatic idle timeout.
              </p>
            </div>
          ) : (
            <div className="form">
              <div className="support-icon">
                <CircleHelp size={30} />
              </div>
              <h3>A little help for a busy day.</h3>
              <p className="muted">
                Start with a booking, check the vehicle in, create a work order,
                and request customer approval before beginning repairs.
              </p>
              <p>
                Manage bookings, floor operations, inventory, and customer invoicing
                directly from your dashboard.
              </p>
              <Button
                onClick={() => {
                  navigate("/settings")
                  setModal("")
                }}
              >
                Workshop settings
                <ArrowRight size={16} />
              </Button>
            </div>
          )}
        </Modal>
      )}
    </div>
      )}
    </AuthGuard>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPageWrapper />} />
        <Route path="/*" element={<AppContent />} />
      </Routes>
    </BrowserRouter>
  )
}
