import { useState, type FormEvent } from "react"
import { ArrowRight, Banknote, CirclePlus, CreditCard, FileText, Package, Search, ShoppingCart, Minus, Plus, ScanBarcode, X } from "lucide-react"
import { Link } from "react-router-dom"
import { fetchBackendApi } from "../../api/client"
import {
  currency, decimal, methods, minor, sources, type Invoice, type InvoiceDetail, type Items, type Method, type Session, type Tender,
} from "./models"
import { Empty, ErrorNote, Loading, useCashQuery, type CheckoutActions } from "./shared"

type TenderDraft = { id: string; method: Method; amount: string; tendered: string; reference: string }
type CheckoutDetails = { tenders: Array<{ method: Method; amount: string; tendered?: string; reference?: string }>; pending: boolean }

function createTender(amount = "", method: Method = "cash"): TenderDraft {
  return { id: crypto.randomUUID(), method, amount, tendered: "", reference: "" }
}


function TenderForm({ due, code, session, enabled, locked, posting, allowPending, onSubmit }: {
  due: number; code: string; session: Session | null; enabled: boolean; locked: boolean; posting: boolean; allowPending: boolean
  onSubmit: (details: CheckoutDetails) => void
}) {
  const [rows, setRows] = useState(() => [createTender(due > 0 ? decimal(due) : "")])
  const [confirmation, setConfirmation] = useState<"unselected" | "confirmed" | "pending">("unselected")
  const [error, setError] = useState("")
  const applied = rows.reduce((sum, row) => sum + minor(row.amount), 0)
  const cash = rows.find((row) => row.method === "cash")
  const change = cash ? minor(cash.tendered || cash.amount) - minor(cash.amount) : 0
  const hasExternal = rows.some((row) => row.method !== "cash")
  const pending = hasExternal && confirmation === "pending"
  function replace(id: string, patch: Partial<TenderDraft>) {
    setRows((previous) => previous.map((row) => row.id === id ? { ...row, ...patch } : row))
    setError("")
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!session || locked || !enabled) return
    if (rows.some((row) => minor(row.amount) <= 0) || applied > due || change < 0) {
      setError("Check each amount, the amount available to collect, and the cash tendered.")
      return
    }
    if (!allowPending && applied !== due) {
      setError("Direct POS requires full payment for the cart total.")
      return
    }
    if (hasExternal && confirmation === "unselected") {
      setError("Choose how the external payment was verified.")
      return
    }
    if (pending && (!allowPending || rows.length !== 1 || cash)) {
      setError("Record a single external tender when confirmation is pending.")
      return
    }
    setError("")
    onSubmit({ pending, tenders: rows.map((row) => row.method === "cash" ? {
      method: row.method, amount: row.amount, tendered: row.tendered || row.amount,
    } : { method: row.method, amount: row.amount, reference: row.reference.trim() }) })
  }
  return <form className="cash-panel cash-tender" onSubmit={submit}>
    <div className="cash-amount">
      <span>{allowPending ? "Amount available to collect" : "Outstanding amount"}</span>
      <strong>{currency(due / 100, code)}</strong>
      <span>{session ? session.register_name : "Open a cash session to collect payment"}</span>
    </div>
    {!session && enabled && <Link className="cash-primary" to="/cashier/session">Open my cash session <ArrowRight size={16} /></Link>}
    {enabled && due > 0 && <fieldset className="cash-entries" disabled={!session || locked || posting}>
      <legend>Payment tenders</legend>
      {rows.map((row, index) => <div className="cash-tender-row" key={row.id}>
        <div className="cash-row">
          <label className="cash-grow">Method {index + 1}
            <select value={row.method} onChange={(e) => {
              setConfirmation("unselected")
              replace(row.id, { method: e.target.value as Method, tendered: "", reference: "" })
            }}>
              {Object.entries(methods).map(([value, label]) =>
                <option disabled={value === "cash" && !!cash && cash.id !== row.id} key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {rows.length > 1 && <button type="button" className="cash-icon" aria-label={`Remove tender ${index + 1}`} onClick={() => {
            setRows((previous) => previous.filter((entry) => entry.id !== row.id))
            setConfirmation("unselected")
          }}><X size={18} /></button>}
        </div>
        <div className="cash-two">
          <label>Amount applied
            <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={row.amount}
              onChange={(e) => replace(row.id, { amount: e.target.value })} />
          </label>
          {row.method === "cash" ? <label>Cash tendered
            <input type="number" inputMode="decimal" min="0.01" step="0.01" placeholder={row.amount || "0.00"} value={row.tendered}
              onChange={(e) => replace(row.id, { tendered: e.target.value })} />
          </label> : <label>External reference
            <input required maxLength={100} value={row.reference} onChange={(e) => replace(row.id, { reference: e.target.value })} />
          </label>}
        </div>
      </div>)}
      {rows.length === 1 && minor(rows[0].amount) !== due && <button type="button" className="cash-text" onClick={() => replace(rows[0].id, { amount: decimal(due) })}>Apply full amount due</button>}
      {rows.length < 8 && <button className="cash-text" type="button" onClick={() => {
        setConfirmation("unselected")
        setRows((previous) => [...previous, createTender(applied < due ? decimal(due - applied) : "", cash ? "card" : "cash")])
      }}><CirclePlus size={16} /> Add split tender</button>}
      {hasExternal && <label>External payment verification
        <select required value={confirmation === "unselected" ? "" : confirmation}
          onChange={(e) => setConfirmation((e.target.value || "unselected") as typeof confirmation)}>
          <option value="">Choose verification status</option>
          <option value="confirmed">Verified externally · record as confirmed</option>
          {allowPending && rows.length === 1 && !cash && <option value="pending">Send for confirmation</option>}
        </select>
        <span className="cash-muted">Enter a terminal, bank or instrument reference. Leave card numbers out.</span>
      </label>}
      <dl className="cash-ledger-list">
        <div><dt>Amount applied</dt><dd>{currency(applied / 100, code)}</dd></div>
        {cash && <div><dt>Change due</dt><dd className="cash-emphasis">{currency(Math.max(0, change) / 100, code)}</dd></div>}
        {allowPending && <div><dt>{pending ? "Available after reservation" : "Available after payment"}</dt><dd>{currency(Math.max(0, due - applied) / 100, code)}</dd></div>}
      </dl>
      <ErrorNote error={error} />
      <button className="cash-primary cash-wide" disabled={posting || applied <= 0} type="submit">
        {pending ? <CreditCard size={17} /> : <Banknote size={17} />}
        {posting ? "Posting…" : pending ? "Send for confirmation" : allowPending ? "Collect payment" : "Complete sale"}
      </button>
    </fieldset>}
  </form>
}

interface CheckoutProps {
  session: Session | null
  code: string
  revision: number
  refresh: () => void
  actions: CheckoutActions
  canCollect: boolean
  canCorrect: boolean
}

export function InvoiceCheckout({ session, code, revision, refresh, actions, canCollect, canCorrect, invoiceId }: CheckoutProps & { invoiceId?: string }) {
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("")
  const queue = useCashQuery<Items<Invoice>>(`invoices?q=${encodeURIComponent(filter)}`, revision)
  const detail = useCashQuery<InvoiceDetail>(invoiceId ? `invoices/${encodeURIComponent(invoiceId)}` : null, revision)
  const invoice = detail.data
  const balance = invoice ? minor(invoice.balance) : 0
  const available = invoice?.status === "issued" && invoice.counter_status !== "cancelled"
    ? Math.max(0, balance - minor(invoice.pending_amount)) : 0
  async function submit(tenders: CheckoutDetails) {
    if (!invoice || !session) return
    const endpoint = `invoices/${invoice.id}`
    await actions.submit(`${endpoint}/checkout`, { ...tenders, expectedBalance: invoice.balance }, session, async () => {
      const latest = await fetchBackendApi<InvoiceDetail>(`cashier/workspace/${endpoint}`)
      if (latest.balance !== invoice.balance || latest.pending_amount !== invoice.pending_amount
        || latest.status !== invoice.status || latest.counter_status !== invoice.counter_status) {
        throw new Error("The payable balance or status changed. Review the refreshed invoice and re-enter the correct amount.")
      }
    })
    refresh()
  }
  function searchInvoices(event: FormEvent) {
    event.preventDefault()
    if (search.trim() === filter) refresh()
    else setFilter(search.trim())
  }
  return <div className="cash-checkout-grid">
    <div className="cash-stack">
      <section className="cash-panel">
        <div className="cash-panel-heading"><div><h2>Invoices awaiting payment</h2>
          <p>Find an invoice by reference, customer, registration, counter sale or job.</p></div><FileText size={21} /></div>
        <form className="cash-search" onSubmit={searchInvoices}>
          <label className="cash-input-icon"><Search size={17} /><input type="search" aria-label="Search invoices" placeholder="Invoice, customer or registration"
            value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          <button className="cash-secondary" type="submit">Search</button>
          {filter && <button className="cash-text" type="button" onClick={() => { setSearch(""); setFilter("") }}>Clear</button>}
        </form>
        {queue.loading && <Loading />}
        <ErrorNote error={queue.error} retry={refresh} />
        {queue.data && !queue.data.items.length && <Empty>{filter ? "No payable invoices match this search." : "There are no payable invoices."}</Empty>}
        {Boolean(queue.data?.items.length) && <div className="cash-table-wrap cash-queue">
          <table className="cash-table">
            <thead><tr><th>Invoice / source</th><th>Customer</th><th className="cash-number">Balance due</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{queue.data?.items.map((item) => <tr key={item.id} className={invoice?.id === item.id || invoiceId === item.id ? "cash-selected" : ""}>
              <td><strong>{item.reference}</strong><small>{sources[item.source]} · {item.source_reference}</small></td>
              <td>{item.customer}<small>{item.registration}</small></td>
              <td className="cash-number">{currency(item.balance, code)}</td>
              <td><Link className="cash-icon" title={`Open ${item.reference}`} aria-label={`Open ${item.reference}`} to={`/cashier/invoice/${item.id}`}><ArrowRight size={17} /></Link></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
      <ErrorNote error={detail.error} retry={refresh} />
      {detail.loading && <Loading />}
      {invoice && <section className="cash-panel" aria-labelledby="cash-invoice-title">
        <div className="cash-panel-heading">
          <div><h2 id="cash-invoice-title">{invoice.reference}</h2><p>{invoice.customer} · {sources[invoice.source]} · {invoice.source_reference}
            {invoice.registration ? ` · ${invoice.registration}` : ""}</p></div>
          <span className="cash-tag">{invoice.counter_status === "cancelled" ? "Cancelled" : invoice.status !== "issued" ? invoice.status
            : balance === 0 ? "Paid" : minor(invoice.amount_paid) > 0 ? "Partially paid" : "Unpaid"}</span>
        </div>
        {invoice.lines.length ? <div className="cash-table-wrap"><table className="cash-table">
          <thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Discount</th><th className="cash-number">Total</th></tr></thead>
          <tbody>{invoice.lines.map((line, index) => <tr key={index}><td>{line.description}</td><td>{Number(line.quantity)}</td>
            <td>{currency(line.unit_price, code)}</td><td>{Number(line.discount_pct)}%</td><td className="cash-number">{currency(line.line_total, code)}</td></tr>)}</tbody>
        </table></div> : <Empty>This invoice has no stored line items. Its issued totals are shown below.</Empty>}
        <dl className="cash-ledger-list">
          <div><dt>Subtotal</dt><dd>{currency(invoice.subtotal, code)}</dd></div>
          <div><dt>Discount</dt><dd>{currency(invoice.discount_amount, code)}</dd></div>
          <div><dt>Tax</dt><dd>{currency(invoice.tax_amount, code)}</dd></div>
          <div><dt>Invoice total</dt><dd>{currency(invoice.total, code)}</dd></div>
          <div><dt>Previously applied</dt><dd>{currency(invoice.amount_paid, code)}</dd></div>
          <div><dt>Outstanding balance</dt><dd>{currency(invoice.balance, code)}</dd></div>
          {minor(invoice.pending_amount) > 0 && <div><dt>Pending confirmation · reserved</dt><dd>{currency(invoice.pending_amount, code)}</dd></div>}
        </dl>
        {invoice.status !== "issued" || invoice.counter_status === "cancelled" ? <p className="cash-note">Only issued, active invoices can receive payments.</p> : null}
        <h3>Previous payments</h3>
        {invoice.payments.length === 0 && <Empty>No payments recorded yet.</Empty>}
        {invoice.payments.map((payment) => <div key={payment.id} className="cash-row cash-record-row">
          <div><strong>{methods[payment.payment_method]} · {currency(payment.amount, code)}</strong>
            <small>{payment.receipt_number || payment.reference_num || "Recorded payment"}
              {minor(payment.corrected || "0") > 0 && ` · ${currency(payment.corrected || "0", code)} corrected`}</small></div>
          {canCorrect && canRefund(payment) && <Link className="cash-text" to={`/cashier/requests?payment=${payment.id}&amount=${decimal(minor(payment.amount) - minor(payment.corrected || "0"))}`}>Request correction</Link>}
        </div>)}
      </section>}
    </div>
    {invoice
      ? <TenderForm key={invoice.id} due={available} code={code} session={session} enabled={canCollect}
          locked={!!actions.attempt} posting={actions.busy} allowPending onSubmit={submit} />
      : <aside className="cash-panel cash-checkout-empty"><Banknote size={24} /><h2>Checkout</h2><p>Select an invoice to see the amount due and payment options.</p></aside>}
  </div>
}

export const canRefund = (payment: Tender) => minor(payment.amount) > minor(payment.corrected || "0")

interface Part {
  id: string; name: string; sku: string; oem_number: string | null; unit: string; selling_price: string; available: string;
  category: string; barcode?: string;
}
interface Customer { id: string; full_name: string; phone: string }
interface Catalog {
  locations: { id: string; code: string; name: string }[]
  locationId: string
  parts: Part[]
  customers: Customer[]
  categories: string[]
}
type OrderLine = { part: Part; quantity: string }
const stepFor = (part: Part) => ["fluids","paint"].includes(part.category) || /^(l|litre|liter|ml|kg|g|liters|litres)$/i.test(part.unit) ? 0.001 : 1
const lineAmount = (line: OrderLine) => Math.round(Number(line.quantity) * minor(line.part.selling_price))

export function DirectPos({ session, code, refresh, revision, actions, canCollect, registerForm }: CheckoutProps & { registerForm?: React.ReactNode }) {
  const [location, setLocation] = useState("")
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [barcode, setBarcode] = useState("")
  const [customerQuery, setCustomerQuery] = useState("")
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [customerMode, setCustomerMode] = useState("walk-in")
  const [cart, setCart] = useState<OrderLine[]>([])
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [paying, setPaying] = useState(false)
  const [clearing, setClearing] = useState(false)
  const query = useCashQuery<Catalog>(session ? `pos?${new URLSearchParams({ locationId: location, q: search, category, customer: customerQuery })}` : null, revision)
  const locationId = location || query.data?.locationId || ""
  const due = cart.reduce((sum, item) => sum + lineAmount(item), 0)
  const pieces = cart.reduce((sum, line) => sum + Number(line.quantity), 0)
  const invalid = cart.some(({ part, quantity }) => Number(quantity) <= 0 || Number(quantity) > Number(part.available)
    || Math.abs(Number(quantity) / stepFor(part) - Math.round(Number(quantity) / stepFor(part))) > 0.00001)

  function quantity(part: Part, value: string) {
    const amount = Number(value)
    if (amount > Number(part.available)) {
      setError(`${part.name} has only ${Number(part.available)} ${part.unit} available at this location.`)
      return
    }
    setError("")
    setCart((old) => old.map((line) => line.part.id === part.id ? { ...line, quantity: value } : line))
  }
  function add(part: Part) {
    const existing = cart.find((line) => line.part.id === part.id)
    if (existing) quantity(part, String(Number(existing.quantity) + 1))
    else if (Number(part.available) < stepFor(part)) setError(`${part.name} is out of stock at this location.`)
    else if (cart.length >= 100) setError("This sale can contain up to 100 distinct parts.")
    else {
      setError("")
      setCart((old) => [...old, { part, quantity: String(Math.min(1, Number(part.available))) }])
    }
  }
  async function recheck(target: string, report: boolean) {
    if (!cart.length) return false
    const latest = await fetchBackendApi<Catalog>(`cashier/workspace/pos?${new URLSearchParams({ locationId: target, ids: cart.map((row) => row.part.id).join(",") })}`)
    const notices: string[] = []
    const updated = cart.map((item) => {
      const part = latest.parts.find((match) => match.id === item.part.id)
      if (!part || Number(part.available) < Number(item.quantity)) notices.push(`${item.part.name}: ${Number(part?.available || 0)} available.`)
      else if (part.selling_price !== item.part.selling_price) notices.push(`${part.name}: now ${currency(part.selling_price, code)} per ${part.unit}.`)
      return { ...item, part: part || { ...item.part, available: "0" } }
    })
    setCart(updated)
    if (report) setError(notices.join(" "))
    return notices.length > 0
  }
  async function changeLocation(target: string) {
    setChecking(true)
    setError("")
    try {
      await recheck(target, true)
      setLocation(target)
      setCategory("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check the order at this location.")
    } finally { setChecking(false) }
  }
  async function scan(event: FormEvent) {
    event.preventDefault()
    if (!barcode.trim() || !locationId || checking || paying) return
    setChecking(true)
    try {
      const result = await fetchBackendApi<Catalog>(`cashier/workspace/pos?${new URLSearchParams({ locationId, barcode: barcode.trim() })}`)
      if (!result.parts.length) setError(`No part at this location matches barcode ${barcode.trim()}.`)
      else { add(result.parts[0]); setBarcode("") }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not look up the barcode.")
    } finally { setChecking(false) }
  }
  async function submit(tenders: CheckoutDetails) {
    if (!locationId || !session || invalid || !cart.length) return
    const result = await actions.submit("pos/checkout", {
      ...tenders, expectedBalance: decimal(due),
      sale: { locationId, customerId: customer?.id, items: cart.map(({ part, quantity }) => ({ partId: part.id, quantity, expectedUnitPrice: part.selling_price })) },
    }, session, async () => {
      if (await recheck(locationId, true)) {
        setPaying(false)
        throw new Error("Review the updated order before collecting payment.")
      }
    })
    if (result === "revalidate") {
      try {
        if (await recheck(locationId, true)) setPaying(false)
      } catch { /* The posting error remains visible and the order is retained. */ }
    }
    refresh()
  }
  if (!session) return <div className="cash-pos-register">{registerForm}</div>
  return <div className="cash-pos-grid">
    {!paying && <section className="cash-panel cash-catalog">
      <div className="cash-panel-heading"><div><h2>New Sale</h2><p>Select parts for the customer’s order.</p></div><Package size={22} /></div>
      <div className="cash-two">
        <label>Selling location<select value={locationId} disabled={checking || paying} onChange={(e) => void changeLocation(e.target.value)}>
          {!query.data?.locations.length && !locationId && <option value="">Choose a location</option>}
          {(query.data?.locations || (locationId ? [{ id: locationId, name: "Loading location…" }] : [])).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Category<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>
          {query.data?.categories.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
      </div>
      <label className="cash-input-icon"><Search size={17} /><input autoFocus type="search" aria-label="Part search"
        placeholder="Search by name, SKU or OEM" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <form className="cash-search" onSubmit={scan}>
        <label className="cash-input-icon"><ScanBarcode size={17} /><input aria-label="Barcode" placeholder="Scan or enter barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} /></label>
        <button className="cash-secondary" disabled={checking || paying} type="submit">Add barcode</button>
      </form>
      {query.loading && <Loading />}
      <ErrorNote error={query.error} retry={refresh} />
      {query.data?.parts.length === 0 && <Empty>No parts match this search at the selected location.</Empty>}
      <div className="cash-part-grid">{query.data?.parts.map((part) => <button className="cash-part-card" key={part.id} type="button"
        aria-label={`Add ${part.name}`} disabled={checking || paying || Number(part.available) < stepFor(part)} onClick={() => add(part)}>
        <strong>{part.name}</strong><small>{part.sku}{part.oem_number ? ` · OEM ${part.oem_number}` : ""}</small>
        <b>{currency(part.selling_price, code)} / {part.unit}</b>
        <span>{Number(part.available) > 0 ? `${Number(part.available)} available` : "Out of stock"}</span>
      </button>)}</div>
      {query.data?.parts.length === 100 && <p className="cash-muted">Showing 100 matches. Refine the search to find more parts.</p>}
    </section>}
    <section className="cash-panel cash-order" id="current-order">
      <div className="cash-panel-heading"><div><h2>Current order</h2><p>{pieces} units · {cart.length} distinct parts</p></div><ShoppingCart size={22} /></div>
      <ErrorNote error={error} />
      {!cart.length && <Empty>Scan a barcode or select a part to start the order.</Empty>}
      {paying && <p className="cash-note">Review the itemized order before confirming payment.</p>}
      <div className="cash-order-lines">{cart.map(({ part, quantity: value }) => <article className="cash-order-line" key={part.id}>
        <div className="cash-row"><strong>{part.name}</strong>{!paying && <button className="cash-icon" aria-label={`Remove ${part.name}`} onClick={() => setCart((old) => old.filter((line) => line.part.id !== part.id))}><X size={16} /></button>}</div>
        <small>{part.sku} · {currency(part.selling_price, code)} / {part.unit}</small>
        {Number(part.available) < Number(value) && <p className="cash-error">{Number(part.available)} available at this location</p>}
        <div className="cash-row">
          {paying ? <span>{Number(value)} × {currency(part.selling_price, code)}</span> : <div className="cash-quantity">
            <button className="cash-icon" aria-label={`Decrease ${part.name}`} disabled={Number(value) <= stepFor(part)} onClick={() => quantity(part, String(Math.max(stepFor(part), Number(value) - 1)))}><Minus size={15} /></button>
            <input aria-label={`Quantity for ${part.name}`} type="number" min={stepFor(part)} step={stepFor(part)} max={part.available} value={value} onChange={(e) => quantity(part, e.target.value)} />
            <button className="cash-icon" aria-label={`Increase ${part.name}`} disabled={Number(value) + 1 > Number(part.available)} onClick={() => quantity(part, String(Number(value) + 1))}><Plus size={15} /></button>
          </div>}
          <strong>{currency(lineAmount({ part, quantity: value }) / 100, code)}</strong>
        </div>
      </article>)}</div>
      <label>Customer<select value={customerMode} disabled={paying} onChange={(e) => { setCustomerMode(e.target.value); setCustomer(null); setCustomerQuery("") }}>
        <option value="walk-in">Walk-in customer</option><option value="existing">Existing customer</option>
      </select></label>
      {customerMode === "existing" && <div className="cash-stack">{customer ?
        <div className="cash-row"><strong>{customer.full_name}</strong>{!paying && <button className="cash-text" onClick={() => setCustomer(null)}>Change customer</button>}</div>
        : <><label>Customer name or phone<input type="search" value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} /></label>
          {query.data?.customers.map((item) => <button className="cash-secondary" key={item.id} onClick={() => setCustomer(item)}>{item.full_name} · {item.phone}</button>)}</>}</div>}
      <div className="cash-order-footer"><dl className="cash-ledger-list"><div><dt>Subtotal</dt><dd>{currency(due / 100, code)}</dd></div>
        <div><dt>Discount</dt><dd>{currency(0, code)}</dd></div><div><dt>Tax</dt><dd>{currency(0, code)}</dd></div>
        <div><dt>Total due</dt><dd>{currency(due / 100, code)}</dd></div></dl>
      {paying ? <button className="cash-text" disabled={actions.busy || !!actions.attempt} onClick={() => setPaying(false)}>Back to order</button> :
        <div className="cash-row"><button className="cash-primary" type="button" disabled={!cart.length || invalid || due <= 0 || checking || !!actions.attempt || (customerMode === "existing" && !customer)} onClick={() => { setPaying(true); window.scrollTo(0, 0) }}>Pay · {currency(due / 100, code)}</button>
          {!!cart.length && <button className="cash-text" onClick={() => setClearing(true)}>Clear order</button>}</div>}</div>
      {clearing && <div className="cash-note" role="alert"><span>Clear all parts and the selected customer?</span>
        <button className="cash-secondary" onClick={() => { setCart([]); setCustomer(null); setCustomerQuery(""); setCustomerMode("walk-in"); setClearing(false); setError("") }}>Clear all</button>
        <button className="cash-text" onClick={() => setClearing(false)}>Keep order</button></div>}
    </section>
    {paying && <TenderForm due={due} code={code} session={session} enabled={canCollect} locked={!!actions.attempt} posting={actions.busy} allowPending={false} onSubmit={submit} />}
    {cart.length > 0 && !paying && <a className="cash-primary cash-view-order" href="#current-order">View Order · {pieces} · {currency(due / 100, code)}</a>}
  </div>
}
