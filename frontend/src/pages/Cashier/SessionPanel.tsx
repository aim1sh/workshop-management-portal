import { useState, type FormEvent } from "react"
import { CalendarClock, Printer, Vault } from "lucide-react"
import { Link } from "react-router-dom"
import { currency, dateTime, decimal, minor, type Items, type Session, type SessionRow, type Totals, type Workspace } from "./models"
import { Empty, ErrorNote, Loading, Pagination, post, Status, useCashQuery, message } from "./shared"

type Props = { workspace: Workspace; revision: number; refresh: () => void; canOpen: boolean; canClose: boolean; canReview: boolean; canDecide: boolean; atCounter?: boolean }

export function sessionStatus(row: SessionRow) {
  return !row.closed_at ? "open" : row.approval_status === "pending" ? "pending" : row.approval_status === "rejected" ? "rejected" : "reconciled"
}

function amountRows(totals: Totals) {
  const payouts = decimal(minor(totals.cash_out) + minor(totals.legacy_payouts || "0"))
  return [
    ["Opening cash", totals.opening_cash], ["Cash retained from receipts", totals.cash_receipts],
    ["Cash in", totals.cash_in], ["Cash payouts", payouts], ["Cash refunds and reversals", totals.cash_refunds],
    ["Expected cash in drawer", totals.expected_cash], ["Non-cash receipts", totals.non_cash],
    ["Non-cash refunds and reversals", totals.non_cash_refunds],
  ]
}

function DrawerTotals({ totals, code }: { totals: Totals; code: string }) {
  return <dl className="cash-ledger-list">
    {amountRows(totals).map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{currency(amount, code)}</dd></div>)}
  </dl>
}

export function SessionPanel({ workspace, refresh, canOpen, canClose, canDecide, atCounter }: Props) {
  const [registerId, setRegisterId] = useState("")
  const [opening, setOpening] = useState("0.00")
  const [registerCode, setRegisterCode] = useState("")
  const [registerName, setRegisterName] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [openKey, setOpenKey] = useState(() => crypto.randomUUID())
  const session = workspace.session
  const code = workspace.business.currency_code
  const timezone = workspace.business.timezone
  const register = registerId || workspace.registers.find((row) => !row.occupied)?.id || ""
  async function open(event: FormEvent) {
    event.preventDefault()
    if (!register || pending) return
    setError("")
    setPending(true)
    try {
      await post("sessions", { registerId: register, openingCash: opening, key: openKey })
      setOpenKey(crypto.randomUUID())
      setNotice("Cash session opened.")
    } catch (err) {
      setError(message(err))
    } finally {
      refresh()
      setPending(false)
    }
  }
  async function addRegister(event: FormEvent) {
    event.preventDefault()
    setError("")
    setPending(true)
    try {
      await post("registers", { code: registerCode, name: registerName })
      setRegisterCode("")
      setRegisterName("")
      setNotice("Register created.")
    } catch (err) {
      setError(message(err))
    } finally {
      refresh()
      setPending(false)
    }
  }
  return <div className="cash-checkout-grid">
    <section className="cash-panel">
      <div className="cash-panel-heading"><div><h2>{atCounter ? "Open Register" : "My Shift"}</h2>
        <p>Each cashier and register can have one open session at this business.</p></div><Vault size={22} /></div>
      {notice && <div className="cash-note cash-success" role="status">{notice}</div>}
      <ErrorNote error={error} />
      {session ? <>
        <div className="cash-row cash-record-row"><div><strong>{session.register_name}</strong><small>Opened {dateTime(session.opened_at, timezone)}</small></div><Status value="open" /></div>
        <DrawerTotals totals={session.totals} code={code} />
        {session.totals.pending_count > 0 && <Link className="cash-text" to="/cashier/pending">{session.totals.pending_count} external payments awaiting verification</Link>}
        {canClose && <Link className="cash-primary" to="/cashier/closing">Go to daily closing</Link>}
      </> : canOpen ? <form className="cash-stack" onSubmit={open}>
        <label>Register<select value={register} required onChange={(e) => { setRegisterId(e.target.value); setOpenKey(crypto.randomUUID()) }}>
          <option value="">Choose a register</option>
          {workspace.registers.map((row) => <option key={row.id} value={row.id} disabled={row.occupied}>{row.code} · {row.name}{row.occupied ? " (in use)" : ""}</option>)}
        </select></label>
        <label>Opening cash ({code})<input type="number" min="0" step="0.01" required value={opening}
          onChange={(e) => { setOpening(e.target.value); setOpenKey(crypto.randomUUID()) }} /></label>
        <button className="cash-primary" type="submit" disabled={pending || !register}>{pending ? "Opening…" : atCounter ? "Open Register" : "Open session"}</button>
      </form> : <Empty>You have no open session.</Empty>}
    </section>
    <div className="cash-stack">
      <aside className="cash-panel"><h2>Session history</h2><p className="cash-muted">View prior shifts, closing counts and approval decisions.</p>
        <Link className="cash-secondary" to="/cashier/closing"><CalendarClock size={17} /> Closing and history</Link></aside>
      {canDecide && <form className="cash-panel cash-stack" onSubmit={addRegister}>
        <h2>Add a register</h2>
        <label>Register code<input required maxLength={20} value={registerCode} onChange={(e) => setRegisterCode(e.target.value)} /></label>
        <label>Register name<input required maxLength={100} value={registerName} onChange={(e) => setRegisterName(e.target.value)} /></label>
        <button className="cash-secondary" type="submit" disabled={pending}>Add register</button>
      </form>}
    </div>
  </div>
}

const faces = [5000, 1000, 500, 100, 75, 50, 20, 10, 5, 2, 1]

function ClosingForm({ session, code, onClosed }: { session: Session; code: string; onClosed: (session: Session) => void }) {
  const [count, setCount] = useState("")
  const [mode, setMode] = useState("amount")
  const [pieces, setPieces] = useState<Record<string, number>>({})
  const [reason, setReason] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [key, setKey] = useState(() => crypto.randomUUID())
  const expected = minor(session.totals.expected_cash)
  const denominationTotal = faces.reduce((sum, face) => sum + (pieces[face] || 0) * face * 100, 0)
  const entered = mode === "amount" ? count !== "" : Object.keys(pieces).length > 0
  const counted = mode === "amount" ? minor(count) : denominationTotal
  const variance = counted - expected
  const recount = session.closed_at !== null
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!entered || sending) return
    setError("")
    setSending(true)
    try {
      const closed = await post<Session>(`sessions/${session.id}/close`, {
        key, expectedCash: session.totals.expected_cash, countedCash: decimal(counted), reason,
        ...(mode === "denominations" && { denominations: pieces }),
      })
      onClosed(closed)
    } catch (err) {
      setError(message(err))
    } finally {
      setSending(false)
    }
  }
  return <form className="cash-stack cash-closing-form cash-no-print" onSubmit={submit}>
    <h3>{recount ? "Submit a corrected count" : "Count the drawer"}</h3>
    {session.totals.pending_count > 0 && <p className="cash-note">Resolve the pending external payments before closing. <Link to="/cashier/pending">Open pending payments</Link></p>}
    {code === "PKR" && <label>Count method<select value={mode} onChange={(e) => { setMode(e.target.value); setKey(crypto.randomUUID()) }}>
      <option value="amount">Enter a total</option><option value="denominations">Count denominations</option>
    </select></label>}
    {mode === "amount" ? <label>Counted cash ({code})<input type="number" inputMode="decimal" min="0" step="0.01" required value={count}
      onChange={(e) => { setCount(e.target.value); setKey(crypto.randomUUID()) }} /></label>
      : <div className="cash-denominations">{faces.map((face) => <label key={face}>PKR {face.toLocaleString()}
        <input type="number" min="0" max="1000000" step="1" value={pieces[face] ?? ""} aria-label={`Count of ${face}`}
          onChange={(e) => { setPieces((old) => ({ ...old, [face]: Number(e.target.value) })); setKey(crypto.randomUUID()) }} />
      </label>)}<strong>Counted {currency(counted / 100, code)}</strong></div>}
    {entered && <div className="cash-row cash-variance"><span>Variance</span><strong>{currency(variance / 100, code)}</strong></div>}
    {(recount || (entered && variance !== 0)) && <label>Closing explanation
      <textarea required minLength={10} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setKey(crypto.randomUUID()) }} />
      <span className="cash-muted">Accounts or the Director will review this count.</span>
    </label>}
    <ErrorNote error={error} />
    <button className="cash-primary" type="submit" disabled={sending || !entered || session.totals.pending_count > 0}>
      {sending ? "Submitting…" : recount ? "Submit recount" : "Close session"}
    </button>
  </form>
}

export function ClosingPanel({ workspace, revision, refresh, canClose, canDecide, selectedId, userId, select }: Props & {
  selectedId?: string; userId: string; select: (id: string) => void
}) {
  const [page, setPage] = useState(1)
  const [notice, setNotice] = useState("")
  const list = useCashQuery<Items<SessionRow>>(`sessions?page=${page}`, revision)
  const selected = useCashQuery<Session>(selectedId ? `sessions/${selectedId}` : null, revision)
  const session = selectedId ? selected.data : workspace.session
  const code = workspace.business.currency_code
  const timezone = workspace.business.timezone
  const closing = session?.closings[0]
  const allowCount = canClose && session?.cashier_id === userId && (!session?.closed_at || closing?.approval_status === "rejected")
  return <div className="cash-checkout-grid">
    <section className="cash-panel cash-worksheet">
      <div className="cash-panel-heading"><div><h2>Daily closing</h2><p>Reconcile the physical drawer and review the posted totals.</p></div><CalendarClock size={22} /></div>
      {notice && <p className="cash-note cash-success cash-no-print" role="status">{notice}</p>}
      <ErrorNote error={selected.error} retry={refresh} />
      {selected.loading && <Loading />}
      {!session && !selected.loading && <Empty>Open a cash session or choose a shift from the history.</Empty>}
      {session && <div className={closing ? "cash-print-target" : undefined}>
        <div className="cash-row cash-record-row"><div><strong>{session.business_name} · {session.register_name}</strong>
          <small>{session.cashier_name} · Opened {dateTime(session.opened_at, timezone)}
            {session.closed_at && ` · Closed ${dateTime(session.closed_at, timezone)}`}</small></div>
          <Status value={sessionStatus({ ...session, approval_status: closing?.approval_status })} /></div>
        <DrawerTotals totals={session.totals} code={code} />
        {closing && <>
          <div className="cash-row"><h3>Closing counts</h3><button type="button" className="cash-secondary cash-no-print" onClick={() => window.print()}><Printer size={17} /> Print closing summary</button></div>
          {session.closings.map((record) => <article className="cash-close-record" key={record.id}>
            <div className="cash-row"><strong>Count {record.revision} · {dateTime(record.submitted_at, timezone)}</strong><Status value={record.approval_status ?? "reconciled"} /></div>
            <dl className="cash-ledger-list">
              <div><dt>Counted cash</dt><dd>{currency(record.counted_cash, code)}</dd></div>
              <div><dt>Expected cash</dt><dd>{currency(record.expected_cash, code)}</dd></div>
              <div><dt>Variance</dt><dd>{currency(record.variance, code)}</dd></div>
            </dl>
            {record.denominations && <p>{Object.entries(record.denominations).filter(([, qty]) => qty > 0).map(([face, qty]) => `${qty} × ${face}`).join(" · ") || "Zero pieces counted"}</p>}
            {record.reason && <p>{record.reason}</p>}
            {record.decided_by_name && record.decided_at && <p>{record.decided_by_name} · {dateTime(record.decided_at, timezone)} · {record.decision_reason}</p>}
            {canDecide && record.approval_status === "pending" && <Link className="cash-text cash-no-print" to="/approvals?category=cash_discrepancy">Review in Approvals</Link>}
          </article>)}
        </>}
      </div>}
      {session && allowCount && <ClosingForm key={`${session.id}/${closing?.revision ?? 0}`} session={session} code={code} onClosed={(closed) => {
        setNotice(closed.closings[0].approval_status === "pending" ? "Session closed. The count was sent for review." : "Session closed and reconciled.")
        select(closed.id)
        refresh()
      }} />}
    </section>
    <aside className="cash-panel cash-no-print">
      <h2>Session history</h2>
      {list.loading && <Loading />}
      <ErrorNote error={list.error} retry={refresh} />
      {list.data?.items.length === 0 && <Empty>No sessions on this page.</Empty>}
      {list.data?.items.map((row) => <button className={`cash-session-row ${session?.id === row.id ? "cash-selected" : ""}`} key={row.id} onClick={() => select(row.id)}>
        <span><strong>{row.register_name}</strong><small>{row.cashier_name} · {dateTime(row.opened_at, timezone)}</small></span>
        <Status value={sessionStatus(row)} />
      </button>)}
      <Pagination page={page} count={list.data?.items.length || 0} onChange={setPage} />
    </aside>
  </div>
}
