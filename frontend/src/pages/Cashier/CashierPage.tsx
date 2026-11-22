import { useState } from "react"
import { BookOpen, CalendarClock, CircleUserRound, Clock, LogOut, ReceiptText, RefreshCw, ShoppingBag, Wallet, ArrowUpDown, CreditCard, Store, Vault } from "lucide-react"
import { Link, NavLink, useNavigate, useParams } from "react-router-dom"
import type { AuthUser } from "../../components/auth/AuthGuard"
import { hasPermission } from "../../hooks/usePermissions"
import { DirectPos, InvoiceCheckout } from "./CheckoutPanel"
import { ClosingPanel, SessionPanel } from "./SessionPanel"
import { CorrectionsPanel, JournalPanel, PendingPanel, ReceiptHistory, ReceiptPanel } from "./CashierRecords"
import { currency, type Workspace } from "./models"
import { Empty, ErrorNote, Loading, Status, useCashQuery, useCheckoutAttempt } from "./shared"
import "./cashier.css"

export default function CashierPage({ user, workshopId, logout }: { user: AuthUser; workshopId: string; logout: () => void }) {
  const route = useParams()["*"] || ""
  const [view, id] = route.split("/")
  const navigate = useNavigate()
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision((value) => value + 1)
  const canInvoice = hasPermission(user, "invoices", "view")
  const canOpen = hasPermission(user, "cashier", "create")
  const canClose = hasPermission(user, "cashier", "edit")
  const canCollect = canOpen && hasPermission(user, "payments", "create")
  const canReceipt = hasPermission(user, "payments", "view")
  const canPos = canCollect && hasPermission(user, "counter_sales", "create")
  const canReview = hasPermission(user, "cashier_review", "view")
  const canDecide = hasPermission(user, "cashier_review", "approve")
  const canCorrect = hasPermission(user, "cashier_corrections", "create")
  const canMove = hasPermission(user, "cashier_movements", "create")
  const canExport = hasPermission(user, "cashier_review", "export")
  const data = useCashQuery<Workspace>("workspace", revision)
  const workspace = data.data
  const session = workspace?.session ?? null
  const checkout = useCheckoutAttempt(`${workshopId}:${user.id}`, (result) => {
    refresh()
    if (result.status === "confirmed") navigate(`/cashier/receipt/${result.receipt.id}?posted=1`)
    else navigate("/cashier/pending?submitted=1")
  })
  const code = workspace?.business.currency_code || "PKR"
  const timezone = workspace?.business.timezone || "Asia/Karachi"
  const records = { code, timezone, revision, refresh, canReview }
  const sessionProps = workspace && { workspace, revision, refresh, canOpen, canClose, canReview, canDecide }
  const checkoutProps = { session, code, revision, refresh, canCollect, canCorrect, actions: checkout }
  const tabs = [
    { path: "", label: "New Sale", icon: ShoppingBag, show: canPos, aliases: ["pos"] },
    { path: "invoices", label: "Pay Existing Invoice", icon: CreditCard, show: canInvoice, aliases: ["invoice"] },
    { path: "pending", label: "Pending payments", icon: Clock, show: canCollect || canReview },
    { path: "receipts", label: "Receipts", icon: ReceiptText, show: canReceipt, aliases: ["receipt"] },
    { path: "session", label: "My Shift", icon: Wallet, show: true },
    { path: "requests", label: "Refunds and reversals", icon: ArrowUpDown, show: canCorrect || canMove || canReview },
    { path: "closing", label: "Daily closing", icon: CalendarClock, show: true },
    { path: "journal", label: "Finance journal", icon: BookOpen, show: canReview },
    { path: "account", label: "My account", icon: CircleUserRound, show: true },
  ].filter((tab) => tab.show)
  const active = tabs.find((tab) => tab.path === view || tab.aliases?.includes(view))

  return <div className="cash-workspace">
    <header className="cash-hero cash-no-print">
      <div className="cash-hero-context">
        <div className="cash-shop-icon"><Store size={22} /></div>
        <div><div className="cash-business">{workspace?.business.name || "Accounts & Finance"}</div>
          <h1>Cashier workspace</h1><p>{workspace?.employee || user.name} · {user.roleName || user.role.replaceAll("_", " ")}</p></div>
      </div>
      <div className="cash-hero-actions">
        <Status value={session ? "open" : "closed"} />
        <button className="cash-icon" type="button" onClick={refresh} title="Refresh cashier workspace" aria-label="Refresh cashier workspace"><RefreshCw size={18} /></button>
      </div>
    </header>
    {session ? <div className="cash-metrics cash-no-print">
      <div><span>Expected drawer cash</span><strong>{currency(session.totals.expected_cash, code)}</strong></div>
      <div><span>Cash retained</span><strong>{currency(session.totals.cash_receipts, code)}</strong></div>
      <div><span>Non-cash received</span><strong>{currency(session.totals.non_cash, code)}</strong></div>
      <div><span>Open register</span><strong>{session.register_name}</strong></div>
    </div> : canOpen && workspace && view !== "" && view !== "pos" && <div className="cash-note cash-setup cash-no-print">
      <Vault size={18} /><span>Open a cash session to start collecting payments.</span>
      <Link className="cash-secondary" to="/cashier/session">Open cash session</Link>
    </div>}
    <nav className="cash-tabs cash-no-print" aria-label="Cashier workspace">
      {tabs.map(({ path, label, icon: Icon }) => <NavLink key={path} to={path ? `/cashier/${path}` : "/cashier"}
        end={!path} className={active?.path === path ? "current" : ""}><Icon size={17} />{label}</NavLink>)}
    </nav>
    {data.loading && !workspace && <Loading />}
    <ErrorNote error={data.error} retry={refresh} />
    {checkout.attempt && !checkout.busy && <div className="cash-note cash-no-print" role="status">
      <span>One checkout has an unconfirmed result. Retry the same request to recover its outcome before beginning another checkout.</span>
      <button className="cash-secondary" onClick={checkout.retry}>Retry saved checkout</button>
    </div>}
    {checkout.busy && <p className="cash-note cash-no-print" role="status">Checking and posting payment…</p>}
    <ErrorNote error={checkout.error} retry={refresh} />
    {workspace && <>
      {!active && view !== "" && <section className="cash-panel"><Empty>This cashier page is unavailable for your role.</Empty><Link className="cash-text" to="/cashier">Return to checkout</Link></section>}
      {(view === "invoices" || view === "invoice" || (!view && !canPos)) && canInvoice && <InvoiceCheckout {...checkoutProps} invoiceId={view === "invoice" ? id : undefined} />}
      {(!view || view === "pos") && canPos && <DirectPos {...checkoutProps} registerForm={sessionProps && <SessionPanel {...sessionProps} atCounter />} />}
      {view === "receipts" && canReceipt && <ReceiptHistory {...records} />}
      {view === "receipt" && id && canReceipt && <ReceiptPanel key={id} receiptId={id} revision={revision} refresh={refresh} canCorrect={canCorrect} />}
      {view === "pending" && active && <PendingPanel {...records} canDecide={canDecide} userId={user.id} />}
      {view === "session" && sessionProps && <SessionPanel {...sessionProps} />}
      {view === "closing" && sessionProps && <ClosingPanel {...sessionProps} selectedId={id} userId={user.id} select={(target) => navigate(`/cashier/closing/${target}`)} />}
      {view === "requests" && active && <CorrectionsPanel {...records} canCorrect={canCorrect} canMove={canMove} session={session} userId={user.id} />}
      {view === "journal" && canReview && <JournalPanel {...records} canExport={canExport} />}
      {view === "account" && <section className="cash-panel cash-account">
        <div className="cash-panel-heading"><div><h2>My account</h2><p>Your active business membership</p></div><CircleUserRound size={22} /></div>
        <dl className="cash-ledger-list">
          <div><dt>Employee</dt><dd>{user.name}</dd></div><div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Business</dt><dd>{workspace.business.name}</dd></div><div><dt>Role</dt><dd>{user.roleName || user.role.replaceAll("_", " ")}</dd></div>
          <div><dt>Session</dt><dd>{session ? session.register_name : "Closed"}</dd></div>
        </dl>
        {session && <p className="cash-muted">Signing out leaves the register open. Use Daily closing to close the session.</p>}
        <button className="cash-secondary" disabled={checkout.busy} onClick={logout}><LogOut size={17} /> Sign out</button>
      </section>}
    </>}
  </div>
}
