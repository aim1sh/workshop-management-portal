import { useEffect, useRef, useState } from "react"
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom"
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Car,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileCheck2,
  FileText,
  Gift,
  LayoutDashboard,
  LayoutGrid,
  List,
  Menu,
  Package,
  PanelLeftClose,
  Search,
  Settings,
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
import { initialBookings, initialJobs, directories, money, type Row, type Booking, type Job } from "./data"
import { Avatar, Button, Modal } from "./components/ui"
import { fetchBackendApi } from "./api/client"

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

type NavItem = [string, string, LucideIcon]
interface NavGroup {
  label: string
  items: NavItem[]
}

const navGroups: NavGroup[] = [
  { label: "", items: [["Overview", "/", LayoutDashboard]] },
  {
    label: "OPERATIONS",
    items: [
      ["Bookings", "/bookings", CalendarDays],
      ["Workboard", "/workboard", LayoutGrid],
      ["Work Orders", "/work-orders", Wrench],
    ],
  },
  {
    label: "CUSTOMERS & VEHICLES",
    items: [
      ["Customers", "/customers", Users],
      ["Vehicles", "/vehicles", Car],
    ],
  },
  {
    label: "SERVICES & BILLING",
    items: [
      ["Service Catalog", "/services", List],
      ["Estimates", "/estimates", FileCheck2],
      ["Invoices", "/invoices", FileText],
    ],
  },
  {
    label: "TEAM",
    items: [
      ["Employees", "/employees", Users],
      ["Schedule & Assignments", "/schedule", CalendarDays],
    ],
  },
  {
    label: "INVENTORY",
    items: [
      ["Parts", "/parts", Package],
      ["Suppliers", "/suppliers", Truck],
      ["Purchase Orders", "/purchase-orders", FileText],
    ],
  },
  {
    label: "GROWTH",
    items: [
      ["Offers & Perks", "/offers", Gift],
      ["Redemptions", "/redemptions", Tag],
      ["Reviews", "/reviews", Star],
    ],
  },
  {
    label: "INSIGHTS",
    items: [
      ["Reports & Analytics", "/reports", ChartNoAxesCombined],
      ["Expenses", "/expenses", Wallet],
    ],
  },
]

const allNav = navGroups.flatMap((g) => g.items)

function AppContent() {
  const location = useLocation()
  const navigate = useNavigate()
  const [bookings, setBookings] = useState(initialBookings)
  const [jobs, setJobs] = useState(initialJobs)
  const [technicians, setTechnicians] = useState<string[]>([])
  const [data, setData] = useState(directories)
  const [settingsDrafts, setSettingsDrafts] = useState<SettingsDrafts>({})
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [closedGroups, setClosedGroups] = useState<string[]>([])
  const [modal, setModal] = useState("")
  const [toast, setToast] = useState("")
  const [search, setSearch] = useState("")
  const [read, setRead] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setModal("")
    document.documentElement.lang = "en"
    document.title = "PitPerks · Workshop Manager"
  }, [location.pathname])

  useEffect(() => {
    // Initial fetch from PostgreSQL live backend
    fetchBackendApi<{ items: Booking[] }>("bookings")
      .then((res) => {
        if (res.items) {
          setBookings(res.items)
        }
      })
      .catch((err) => console.log("[API] Bookings fetch:", err.message))

    fetchBackendApi<{ items: Job[] }>("work-orders")
      .then((res) => {
        if (res.items) {
          setJobs(res.items)
        }
      })
      .catch((err) => console.log("[API] Work orders fetch:", err.message))

    fetchBackendApi<{ items: Array<{ name: string; phone: string; vehicles: number; visits: number; lastVisit: string }> }>("customers")
      .then((res) => {
        if (res.items) {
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
      .catch((err) => console.log("[API] Customers fetch:", err.message))

    fetchBackendApi<{ items: Array<{ vehicle: string; plate: string; owner: string; year: number | null; mileage: string }> }>("vehicles")
      .then((res) => {
        if (res.items) {
          setData((prev) => ({
            ...prev,
            vehicles: {
              ...prev.vehicles,
              rows: res.items.map((v) => ({
                Vehicle: v.vehicle,
                Registration: v.plate,
                Customer: v.owner,
                Year: v.year || "—",
                Mileage: v.mileage,
                "Last service": "—",
              })),
            },
          }))
        }
      })
      .catch((err) => console.log("[API] Vehicles fetch:", err.message))

    fetchBackendApi<{ items: Array<{ name: string; category: string; duration: string; price: number }> }>("services")
      .then((res) => {
        if (res.items) {
          setData((prev) => ({
            ...prev,
            services: {
              ...prev.services,
              rows: res.items.map((s) => ({
                Service: s.name,
                Category: s.category,
                Duration: s.duration,
                Price: `PKR ${s.price.toLocaleString("en-PK")}`,
                Status: "Active",
              })),
            },
          }))
        }
      })
      .catch((err) => console.log("[API] Services fetch:", err.message))

    fetchBackendApi<{ items: Array<{ name: string; sku: string; stock: number; reserved: number; reorder: number; unitCost: number }> }>("parts")
      .then((res) => {
        if (res.items) {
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
      .catch((err) => console.log("[API] Parts fetch:", err.message))

    fetchBackendApi<{ items: Array<{ name: string; contactPerson: string; category: string; phone: string }> }>("suppliers")
      .then((res) => {
        if (res.items) {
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
      .catch((err) => console.log("[API] Suppliers fetch:", err.message))

    fetchBackendApi<{ items: Array<{ invoiceNumber: string; customerName: string; workOrderNumber: string; issuedAt: string; totalAmount: number; status: string }> }>("invoices")
      .then((res) => {
        if (res.items) {
          setData((prev) => ({
            ...prev,
            invoices: {
              ...prev.invoices,
              rows: res.items.map((inv) => ({
                Invoice: inv.invoiceNumber,
                Customer: inv.customerName,
                "Work order": inv.workOrderNumber,
                Issued: inv.issuedAt
                  ? new Date(inv.issuedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "—",
                Amount: money(inv.totalAmount),
                Status: inv.status,
              })),
            },
          }))
        }
      })
      .catch((err) => console.log("[API] Invoices fetch:", err.message))

    fetchBackendApi<{ items: Array<{ id?: string; name?: string; fullName?: string; role?: string; email?: string; specialty?: string; activeJobs?: number; status?: string; isActive?: boolean }> }>("employees")
      .then((res) => {
        if (res.items) {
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
      .catch((err) => console.log("[API] Employees fetch:", err.message))

    fetchBackendApi<string[]>("technicians")
      .then((techs) => {
        if (Array.isArray(techs)) {
          setTechnicians(techs)
        }
      })
      .catch((err) => console.log("[API] Technicians fetch:", err.message))
  }, [])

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

  const title =
    location.pathname === "/bookings/new"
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
    search.length > 1
      ? [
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
          .filter((r) => r.text.toLowerCase().includes(search.toLowerCase()))
          .slice(0, 7)
      : []

  const updateDirectory = (key: string, row: Row) => {
    setData({
      ...data,
      [key]: {
        ...data[key],
        rows: [...data[key].rows, row],
      },
    })
    if (key === "employees" && row.Employee) {
      setTechnicians((prev) => Array.from(new Set([...prev, String(row.Employee)])))
    }
    notify("Record saved.")
  }

  return (
    <div className={`app ${collapsed ? "is-collapsed" : ""}`}>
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
            <strong>AutoCare Workshop</strong>
            <small>Gulberg, Lahore</small>
          </span>
          <ChevronDown size={14} />
        </button>
        <nav>
          {navGroups.map((group, gi) => {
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
            <Avatar name="Hassan Ahmed" />
            <span>
              <strong>Hassan Ahmed</strong>
              <small>Workshop owner</small>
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
              <Avatar name="Hassan Ahmed" />
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        <main>
          <Routes>
            <Route
              path="/"
              element={
                <OverviewPage
                  bookings={bookings}
                  jobs={jobs}
                  invoices={data.invoices.rows}
                  open={open}
                  technicians={technicians}
                />
              }
            />
            <Route
              path="/bookings"
              element={
                <BookingsPage
                  bookings={bookings}
                  setBookings={setBookings}
                  open={open}
                  notify={notify}
                />
              }
            />
            <Route
              path="/bookings/new"
              element={
                <NewBookingPage
                  bookings={bookings}
                  setBookings={setBookings}
                  services={data.services.rows}
                  notify={notify}
                  technicians={technicians}
                />
              }
            />
            <Route
              path="/workboard"
              element={<WorkboardPage jobs={jobs} open={open} />}
            />
            <Route
              path="/work-orders"
              element={<WorkOrdersPage jobs={jobs} open={open} />}
            />
            <Route
              path="/work-orders/new"
              element={
                <NewWorkOrderPage
                  jobs={jobs}
                  setJobs={setJobs}
                  bookings={bookings}
                  services={data.services.rows}
                  notify={notify}
                  technicians={technicians}
                />
              }
            />
            <Route
              path="/work-orders/:id"
              element={
                <WorkOrderDetailPage
                  jobs={jobs}
                  setJobs={setJobs}
                  notify={notify}
                />
              }
            />
            <Route
              path="/customers"
              element={
                <CustomersPage
                  config={data.customers}
                  onAdd={(r) => updateDirectory("customers", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/vehicles"
              element={
                <VehiclesPage
                  config={data.vehicles}
                  onAdd={(r) => updateDirectory("vehicles", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/services"
              element={
                <ServicesPage
                  config={data.services}
                  onAdd={(r) => updateDirectory("services", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/estimates"
              element={
                <EstimatesPage
                  config={data.estimates}
                  onAdd={(r) => updateDirectory("estimates", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/invoices"
              element={
                <InvoicesPage
                  config={data.invoices}
                  onAdd={(r) => updateDirectory("invoices", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/employees"
              element={
                <EmployeesPage
                  config={data.employees}
                  onAdd={(r) => updateDirectory("employees", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/schedule"
              element={
                <SchedulePage
                  jobs={jobs}
                  setJobs={setJobs}
                  notify={notify}
                  technicians={technicians}
                />
              }
            />
            <Route
              path="/parts"
              element={
                <InventoryPage
                  config={data.inventory}
                  onAdd={(r) => updateDirectory("inventory", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/inventory"
              element={
                <InventoryPage
                  config={data.inventory}
                  onAdd={(r) => updateDirectory("inventory", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/suppliers"
              element={
                <SuppliersPage
                  config={data.suppliers}
                  onAdd={(r) => updateDirectory("suppliers", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/purchase-orders"
              element={
                <PurchaseOrdersPage
                  config={data["purchase-orders"]}
                  onAdd={(r) => updateDirectory("purchase-orders", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/offers"
              element={
                <OffersPage
                  config={data.offers}
                  onAdd={(r) => updateDirectory("offers", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/redemptions"
              element={
                <RedemptionsPage
                  config={data.redemptions}
                  onAdd={(r) => updateDirectory("redemptions", r)}
                  notify={notify}
                />
              }
            />
            <Route
              path="/expenses"
              element={
                <ExpensesPage
                  config={data.expenses}
                  onAdd={(r) => updateDirectory("expenses", r)}
                  notify={notify}
                />
              }
            />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route
              path="/reports"
              element={
                <ReportsPage jobs={jobs} invoices={data.invoices.rows} />
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  notify={notify}
                  drafts={settingsDrafts}
                  setDrafts={setSettingsDrafts}
                />
              }
            />
            <Route
              path="/notifications"
              element={<ActivityPage read={read} setRead={setRead} />}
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
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {modal === "customer" && (
        <Modal title="Add customer" onClose={() => setModal("")}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              setData({
                ...data,
                customers: {
                  ...data.customers,
                  rows: [
                    ...data.customers.rows,
                    {
                      Name: String(f.get("name")),
                      Phone: String(f.get("phone")),
                      Vehicles: 0,
                      Visits: 0,
                      "Last visit": "Not yet visited",
                      Balance: money(0),
                    },
                  ],
                },
              })
              setModal("")
              notify("Customer added.")
            }}
          >
            <label>
              Full name
              <input name="name" required />
            </label>
            <label>
              Phone
              <input name="phone" required pattern="[0-9+ ()-]{10,16}" />
            </label>
            <Button variant="primary" type="submit">
              Add customer
            </Button>
          </form>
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
                  <strong>AutoCare Workshop</strong>
                  <p>Gulberg III, Lahore · Main branch</p>
                </div>
                <Check size={18} />
              </div>
              <p className="muted">
                AutoCare Workshop is configured with one primary service facility.
              </p>
            </div>
          ) : modal === "account" ? (
            <div className="form">
              <div className="account-profile">
                <Avatar name="Hassan Ahmed" />
                <div>
                  <h3>Hassan Ahmed</h3>
                  <p>Owner · AutoCare Workshop</p>
                </div>
              </div>
              <Button
                onClick={() => {
                  navigate("/settings")
                  setModal("")
                }}
              >
                Account & security settings
                <ArrowRight size={16} />
              </Button>
              <p className="muted">
                Authenticated as Hassan Ahmed (Workshop Owner).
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
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  )
}
