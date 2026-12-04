import { useState, type FormEvent } from "react"
import { ArrowRight, ArrowUpDown, BookOpen, CheckCircle2, Clock, Download, Printer, ReceiptText } from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"
import {
  currency, dateTime, decimal, methods, minor, requestKinds, sources,
  type Correction, type Items, type JournalEntry, type Kind, type Pending, type Receipt, type Session,
} from "./models"
import { Empty, ErrorNote, Loading, message, Pagination, post, Status, useCashQuery } from "./shared"
import { canRefund } from "./CheckoutPanel"

type RecordsProps = { code: string; timezone: string; revision: number; refresh: () => void; canReview: boolean }

export function ReceiptPanel({ receiptId, revision, refresh, canCorrect }: { receiptId: string; revision: number; refresh: () => void; canCorrect: boolean }) {
  const [layout, setLayout] = useState("standard")
  const receiptQuery = useCashQuery<Receipt>(`receipts/${encodeURIComponent(receiptId)}`, revision)
  const receipt = receiptQuery.data
  const [anchor] = useSearchParams()
  if (!receipt) return <section className="cash-panel">{receiptQuery.loading && <Loading />}<ErrorNote error={receiptQuery.error} retry={refresh} /></section>
  const { snapshot: info } = receipt
  const code = info.currency
  return <div className="cash-voucher">
    <div className="cash-row cash-no-print">
      <Link className="cash-text" to="/cashier/receipts">← Receipts and history</Link>
      <Link className="cash-primary" to="/cashier"><ArrowRight size={17} /> Next Sale</Link>
    </div>
    {anchor.get("posted") === "1" && <div className="cash-note cash-success cash-no-print" role="status">
      <CheckCircle2 size={18} /> Payment recorded. Receipt {receipt.receipt_number} was issued.
    </div>}
    <section className={`cash-panel cash-print-target cash-voucher-paper cash-print-${layout}`}>
      <div className="cash-panel-heading">
        <div><p>{info.business}</p><h2>Payment receipt</h2><p>{receipt.receipt_number} · {dateTime(receipt.issued_at, info.timezone)}</p></div>
        <ReceiptText size={26} />
      </div>
      <Status value={receipt.status || "confirmed"} />
      <dl className="cash-ledger-list">
        <div><dt>Cashier</dt><dd>{info.cashier}</dd></div>
        <div><dt>Register</dt><dd>{info.register}</dd></div>
        <div><dt>Customer</dt><dd>{info.customer}</dd></div>
        <div><dt>Invoice</dt><dd>{info.invoiceReference}</dd></div>
        <div><dt>{sources[info.source]}</dt><dd>{info.sourceReference}</dd></div>
        {info.registration && <div><dt>Registration</dt><dd>{info.registration}</dd></div>}
      </dl>
      <h3>Tenders</h3>
      {receipt.payments?.map((payment) => <div className="cash-receipt-tender" key={payment.id}>
        <div className="cash-row"><strong>{methods[payment.payment_method]}</strong><strong>{currency(payment.amount, code)}</strong></div>
        <dl className="cash-ledger-list">
          {payment.reference_num && <div><dt>External reference</dt><dd>{payment.reference_num}</dd></div>}
          {payment.cash_tendered != null && <div><dt>Cash tendered</dt><dd>{currency(payment.cash_tendered, code)}</dd></div>}
          {payment.cash_change != null && <div><dt>Cash change</dt><dd>{currency(payment.cash_change, code)}</dd></div>}
          {minor(payment.corrected || "0") > 0 && <div><dt>Corrected since issue</dt><dd>{currency(payment.corrected || "0", code)}</dd></div>}
        </dl>
        {canCorrect && canRefund(payment) && <Link className="cash-text cash-no-print"
          to={`/cashier/requests?payment=${payment.id}&amount=${decimal(minor(payment.amount) - minor(payment.corrected || "0"))}`}>Request correction for {methods[payment.payment_method]}</Link>}
      </div>)}
      <dl className="cash-ledger-list cash-receipt-total">
        <div><dt>Total applied</dt><dd>{currency(receipt.amount, code)}</dd></div>
        <div><dt>Remaining balance at issue</dt><dd>{currency(receipt.remaining_balance, code)}</dd></div>
      </dl>
    </section>
    <div className="cash-row cash-no-print">
      <label>Print layout<select value={layout} onChange={(e) => setLayout(e.target.value)}><option value="standard">Standard paper</option><option value="compact">Compact · 80 mm</option></select></label>
      <button className="cash-secondary" onClick={() => window.print()}><Printer size={17} /> Print Receipt</button>
    </div>
  </div>
}

const emptyFilters = { from: "", to: "", reference: "", customer: "", source: "", method: "", status: "", cashier: "" }

export function ReceiptHistory({ revision, refresh, canReview }: RecordsProps) {
  const [filters, setFilters] = useState(emptyFilters)
  const [active, setActive] = useState(emptyFilters)
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ ...active, page: String(page) })
  const list = useCashQuery<Items<Receipt>>(`receipts?${params}`, revision)
  const input = (key: keyof typeof emptyFilters) => ({
    value: filters[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilters({ ...filters, [key]: event.target.value }),
  })
  return <section className="cash-panel">
    <div className="cash-panel-heading"><div><h2>Receipts and transaction history</h2><p>Open any available receipt to review or reprint it.</p></div><ReceiptText size={22} /></div>
    <form className="cash-filters" onSubmit={(e) => { e.preventDefault(); setActive(filters); setPage(1) }}>
      <label>From<input type="date" {...input("from")} /></label>
      <label>To<input type="date" {...input("to")} /></label>
      <label>Reference<input type="search" {...input("reference")} /></label>
      <label>Customer<input type="search" {...input("customer")} /></label>
      <label>Source<select {...input("source")}><option value="">All sources</option>{Object.entries(sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Method<select {...input("method")}><option value="">All methods</option>{Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Status<select {...input("status")}><option value="">All statuses</option><option value="confirmed">Confirmed</option>
        <option value="partially_corrected">Partly corrected</option><option value="corrected">Corrected</option></select></label>
      {canReview && <label>Cashier<input type="search" {...input("cashier")} /></label>}
      <div className="cash-row cash-filter-actions">
        <button type="submit" className="cash-secondary">Apply filters</button>
        <button type="button" className="cash-text" onClick={() => { setActive(emptyFilters); setFilters(emptyFilters); setPage(1) }}>Reset</button>
      </div>
    </form>
    {list.loading && <Loading />}
    <ErrorNote error={list.error} retry={refresh} />
    {list.data?.items.length === 0 && <Empty>No receipts match these filters.</Empty>}
    {Boolean(list.data?.items.length) && <div className="cash-table-wrap"><table className="cash-table">
      <thead><tr><th>Receipt</th><th>Customer / invoice</th><th>Cashier</th><th>Status</th><th className="cash-number">Applied</th><th><span className="sr-only">Open</span></th></tr></thead>
      <tbody>{list.data?.items.map((receipt) => <tr key={receipt.id}>
        <td><strong>{receipt.receipt_number}</strong><small>{dateTime(receipt.issued_at, receipt.snapshot.timezone)}</small></td>
        <td>{receipt.snapshot.customer}<small>{receipt.snapshot.invoiceReference}</small></td><td>{receipt.snapshot.cashier}</td>
        <td><Status value={receipt.status || "confirmed"} /></td><td className="cash-number">{currency(receipt.amount, receipt.snapshot.currency)}</td>
        <td><Link className="cash-icon" aria-label={`Open receipt ${receipt.receipt_number}`} to={`/cashier/receipt/${receipt.id}`}><ArrowRight size={17} /></Link></td>
      </tr>)}</tbody>
    </table></div>}
    <Pagination page={page} count={list.data?.items.length || 0} onChange={setPage} />
  </section>
}

export function PendingPanel({ code, timezone, revision, refresh, userId, canDecide }: RecordsProps & { userId: string; canDecide: boolean }) {
  const [params] = useSearchParams()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Pending | null>(null)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState(params.get("submitted") === "1" ? "External payment queued for verification. The reserved amount is held on the invoice." : "")
  const list = useCashQuery<Items<Pending>>(`pending?page=${page}`, revision)
  async function decide(decision: "confirmed" | "rejected") {
    if (!selected || busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await post(`pending/${selected.id}/decide`, { decision, reason })
      setSelected(null)
      setReason("")
      setNotice(decision === "confirmed" ? "External payment confirmed. The invoice and receipt were updated." : "Payment rejected. The reserved balance is available again.")
      refresh()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return <section className="cash-panel">
    <div className="cash-panel-heading"><div><h2>Pending payments</h2>
      <p>External tenders reserve part of the invoice balance until Accounts confirms or rejects them.</p></div><Clock size={22} /></div>
    <Link className="cash-secondary" to="/cashier/invoices">Find invoices awaiting payment <ArrowRight size={16} /></Link>
    {notice && <p className="cash-note cash-success" role="status">{notice}</p>}
    {selected && <form className="cash-stack cash-subform" onSubmit={(e) => {
      e.preventDefault()
      const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement
      void decide(button.value === "rejected" ? "rejected" : "confirmed")
    }}>
      <h3>Verify {selected.external_reference}</h3>
      <p>{methods[selected.method]} · {selected.invoice_reference} · {currency(selected.amount, code)}</p>
      <label>Verification note<textarea required minLength={10} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <ErrorNote error={error} />
      <div className="cash-row"><button className="cash-primary" type="submit" value="confirmed" disabled={busy}>{busy ? "Submitting…" : "Confirm payment"}</button>
        <button className="cash-secondary" type="submit" value="rejected" disabled={busy}>Reject payment</button>
        <button className="cash-text" type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button></div>
    </form>}
    {list.loading && <Loading />}
    <ErrorNote error={list.error} retry={refresh} />
    {list.data?.items.length === 0 && <Empty>No external payments on this page.</Empty>}
    {list.data?.items.map((item) => <div className="cash-row cash-record-row" key={item.id}>
      <div><strong>{item.invoice_reference} · {currency(item.amount, code)}</strong>
        <small>{methods[item.method]} · {item.external_reference} · {item.cashier_name} · {dateTime(item.created_at, timezone)}</small>
        {item.reason && <small>{item.reason}</small>}</div>
      <Status value={item.status === "pending" ? "pending_confirmation" : item.status} />
      {item.receipt_id && <Link className="cash-text" to={`/cashier/receipt/${item.receipt_id}`}>View receipt</Link>}
      {canDecide && item.status === "pending" && item.cashier_id !== userId && <button className="cash-secondary" onClick={() => {
        setSelected(item); setReason(""); setError("")
      }}>Review</button>}
    </div>)}
    <Pagination page={page} count={list.data?.items.length || 0} onChange={setPage} />
  </section>
}

export function CorrectionsPanel({ code, timezone, revision, refresh, canReview, canCorrect, canMove, session, userId }: RecordsProps & {
  canCorrect: boolean; canMove: boolean; session: Session | null; userId: string
}) {
  const [params, setParams] = useSearchParams()
  const payment = params.get("payment")
  const [kind, setKind] = useState<Kind>(payment ? "refund" : "cash_in")
  const [amount, setAmount] = useState(params.get("amount") || "")
  const [reason, setReason] = useState("")
  const [reference, setReference] = useState("")
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [selected, setSelected] = useState<Correction | null>(null)
  const [external, setExternal] = useState("")
  const [page, setPage] = useState(1)
  const list = useCashQuery<Items<Correction>>(`requests?page=${page}`, revision)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError("")
    setNotice("")
    setBusy(true)
    try {
      if (selected) {
        await post(`requests/${selected.id}/execute`, { key, sessionId: session?.id, executionReference: external })
        setSelected(null)
        setExternal("")
        setNotice("Approved correction recorded in the session and finance journal.")
      } else {
        await post("requests", { key, kind, amount, reason, reference, paymentId: payment || undefined })
        setParams({})
        setAmount("")
        setReason("")
        setReference("")
        setKind("cash_in")
        setNotice("Request submitted for approval.")
      }
      setKey(crypto.randomUUID())
      refresh()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const freshKey = () => setKey(crypto.randomUUID())
  const pendingForm = payment ? canCorrect : canMove
  const externalCorrection = selected?.payment_method && selected.payment_method !== "cash"
  return <div className="cash-checkout-grid">
    <section className="cash-panel">
      <div className="cash-panel-heading"><div><h2>Refunds, reversals and cash movements</h2>
        <p>Track requests from approval through completion.</p></div><ArrowUpDown size={22} /></div>
      {notice && <p className="cash-note cash-success" role="status">{notice}</p>}
      {list.loading && <Loading />}
      <ErrorNote error={list.error} retry={refresh} />
      {list.data?.items.length === 0 && <Empty>No requests on this page.</Empty>}
      {list.data?.items.map((item) => <article key={item.id} className="cash-close-record">
        <div className="cash-row"><strong>{requestKinds[item.kind]} · {currency(item.amount, code)}</strong><Status value={item.status} /></div>
        <p className="cash-muted">{[item.receipt_number, item.invoice_reference, item.payment_method && methods[item.payment_method], item.requester, dateTime(item.created_at, timezone)].filter(Boolean).join(" · ")}</p>
        <p>{item.reason} · {item.supporting_reference}</p>
        {item.decision_reason && <p>{item.decider} · {item.decision_reason}</p>}
        {item.execution_reference && <p>External reference {item.execution_reference}</p>}
        {item.applied_at && <p>Completed {dateTime(item.applied_at, timezone)}</p>}
        {canReview && item.requested_by !== userId && item.status === "pending" && <Link className="cash-text" to={`/approvals?category=${item.kind}`}>Review in Approvals</Link>}
        {item.status === "approved" && session && item.requested_by === userId && <button className="cash-secondary" onClick={() => {
          setSelected(item); setError(""); freshKey()
        }}>Record completed {requestKinds[item.kind].toLowerCase()}</button>}
        {item.status === "approved" && !session && item.requested_by === userId && <Link className="cash-text" to="/cashier/session">Open a session to record completion</Link>}
      </article>)}
      <Pagination page={page} count={list.data?.items.length || 0} onChange={setPage} />
    </section>
    <section className="cash-panel">
      <h2>{selected ? "Record completion" : payment ? "Request a correction" : "Request a drawer movement"}</h2>
      {selected ? <form className="cash-stack" onSubmit={submit}>
        <p>{requestKinds[selected.kind]} · {currency(selected.amount, code)}</p>
        <p className="cash-muted">{externalCorrection ? "Complete the external action first, then enter the processor or bank reference." : "Record this after the drawer cash has moved."}</p>
        {externalCorrection && <label>External correction reference<input required maxLength={100} value={external} onChange={(e) => { setExternal(e.target.value); freshKey() }} /></label>}
        <ErrorNote error={error} />
        <div className="cash-row"><button className="cash-primary" type="submit" disabled={busy || !session}>{busy ? "Posting…" : "Record completion"}</button>
          <button className="cash-text" type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button></div>
      </form> : pendingForm ? <form className="cash-stack" onSubmit={submit}>
        {payment && <p className="cash-muted">This request is linked to one original tender. Physical parts returns are recorded in Inventory.</p>}
        <label>Request type<select value={kind} onChange={(e) => { setKind(e.target.value as Kind); freshKey() }}>
          {payment ? <><option value="refund">Refund</option><option value="reversal">Payment reversal</option></>
            : <><option value="cash_in">Cash in</option><option value="cash_out">Cash out</option></>}
        </select></label>
        <label>Amount ({code})<input required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); freshKey() }} /></label>
        <label>Supporting reference<input required maxLength={100} value={reference} onChange={(e) => { setReference(e.target.value); freshKey() }} /></label>
        <label>Reason<textarea required minLength={10} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); freshKey() }} /></label>
        <ErrorNote error={error} />
        <button className="cash-primary" type="submit" disabled={busy}>{busy ? "Submitting…" : "Send request for approval"}</button>
      </form> : <Empty>Select a tender in an invoice or receipt to request a refund or reversal.</Empty>}
      {canCorrect && !payment && <Link className="cash-text" to="/cashier/receipts">Find an original receipt <ArrowRight size={15} /></Link>}
    </section>
  </div>
}

function downloadJournal(entries: JournalEntry[]) {
  const quote = (value: string) => `"${(/^[=+\-@\t\r\n]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`
  const rows = [
    ["Posted at", "Source", "Source ID", "Session ID", "Invoice", "Debit", "Credit", "Amount"],
    ...entries.map((entry) => [entry.posted_at, entry.source_type, entry.source_id, entry.session_id, entry.invoice_reference || "", entry.debit_account, entry.credit_account, entry.amount]),
  ]
  const url = URL.createObjectURL(new Blob([rows.map((row) => row.map(quote).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }))
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = "cashier-journal.csv"
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function JournalPanel({ code, timezone, revision, refresh, canExport }: RecordsProps & { canExport: boolean }) {
  const [page, setPage] = useState(1)
  const list = useCashQuery<Items<JournalEntry>>(`journal?page=${page}`, revision)
  const entries = list.data?.items || []
  return <section className="cash-panel">
    <div className="cash-panel-heading"><div><h2>Cashier posting journal</h2><p>Double-entry postings for confirmed tenders, completed corrections and approved drawer variances.</p></div><BookOpen size={22} /></div>
    {canExport && entries.length > 0 && <button className="cash-secondary" onClick={() => downloadJournal(entries)}><Download size={17} /> Export current page</button>}
    {list.loading && <Loading />}
    <ErrorNote error={list.error} retry={refresh} />
    {list.data && entries.length === 0 && <Empty>No journal entries on this page.</Empty>}
    {entries.length > 0 && <div className="cash-table-wrap"><table className="cash-table">
      <thead><tr><th>Posting</th><th>Debit</th><th>Credit</th><th className="cash-number">Amount</th></tr></thead>
      <tbody>{entries.map((entry) => <tr key={entry.id}>
        <td><strong>{entry.source_type.replaceAll("_", " ")}</strong><small>{dateTime(entry.posted_at, timezone)}{entry.invoice_reference && ` · ${entry.invoice_reference}`}</small></td>
        <td>{entry.debit_account} · {entry.debit_name}</td><td>{entry.credit_account} · {entry.credit_name}</td><td className="cash-number">{currency(entry.amount, code)}</td>
      </tr>)}</tbody>
    </table></div>}
    <Pagination page={page} count={entries.length} onChange={setPage} />
  </section>
}
