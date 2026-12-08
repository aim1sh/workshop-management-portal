import { useEffect, useRef, useState, type ReactNode } from "react"
import { AlertCircle, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import type { Receipt, Session } from "./models"

export const message = (error: unknown) => error instanceof Error ? error.message : "The request failed. Try again."
export const errorStatus = (error: unknown) => (error as { status?: number } | undefined)?.status
export function post<T>(path: string, body: object) {
  return fetchBackendApi<T>(`cashier/workspace/${path === 'workspace' ? '' : path}`, { method: "POST", body: JSON.stringify(body) })
}

export function useCashQuery<T>(path: string | null, revision = 0) {
  const [state, set] = useState<{ path: string; revision: number; data?: T; error?: string } | null>(null)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    fetchBackendApi<T>(`cashier/workspace/${path === 'workspace' ? '' : path}`, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) set({ path, revision, data }) },
      (error: unknown) => { if (!controller.signal.aborted) set({ path, revision, error: message(error) }) },
    )
    return () => controller.abort()
  }, [path, revision])
  return { data: state?.path === path ? state?.data : undefined, error: state?.path === path ? state?.error : undefined,
    loading: Boolean(path) && (state?.path !== path || state?.revision !== revision) }
}

export type CheckoutResult = { status: "confirmed"; receipt: Receipt } | { status: "pending"; payment: { id: string; amount: string } }
export interface Attempt { endpoint: string; payload: object; sessionId: string; started: string }

export function useCheckoutAttempt(scope: string, onSuccess: (result: CheckoutResult) => void) {
  const storageKey = `pitperks:cashier-checkout:v1:${scope}`
  const [attempt, setAttempt] = useState<Attempt | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || "null") as Attempt | null }
    catch { return null }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  function store(value: Attempt | null) {
    setAttempt(value)
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value))
      else sessionStorage.removeItem(storageKey)
    } catch { /* In-memory retries remain available. */ }
  }
  async function submit(endpoint: string, payload: object, session: Session, preflight?: () => Promise<void>) {
    if (lock.current || attempt) return
    const next = {
      endpoint, payload: { ...payload, key: crypto.randomUUID(), sessionId: session.id },
      sessionId: session.id, started: new Date().toISOString(),
    }
    return send(next, preflight)
  }
  async function send(next: Attempt, preflight?: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError("")
    let dispatched = false
    try {
      await preflight?.()
      store(next)
      dispatched = true
      const result = await post<CheckoutResult>(next.endpoint, next.payload)
      store(null)
      onSuccess(result)
      return "posted"
    } catch (err) {
      const status = errorStatus(err)
      setError(message(err))
      if (!dispatched || (status && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 408 && status !== 429)) {
        store(null)
      }
      if (dispatched && (status === 409 || status === 422)) return "revalidate"
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { attempt, busy, error, submit, retry: () => attempt && send(attempt), clearError: () => setError("") }
}
export type CheckoutActions = ReturnType<typeof useCheckoutAttempt>

export function ErrorNote({ error, retry }: { error?: string; retry?: () => void }) {
  if (!error) return null
  return <div className="cash-note cash-error" role="alert"><AlertCircle size={17} /><span>{error}</span>
    {retry && <button className="cash-secondary" onClick={retry}>Refresh</button>}
  </div>
}
export function Loading() {
  return <p className="cash-loading cash-muted" role="status"><LoaderCircle size={17} className="cash-spin" /> Loading…</p>
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="cash-empty">{children}</p>
}
export function Status({ value }: { value: string }) {
  const label: Record<string, string> = {
    pending: "Pending approval", pending_confirmation: "Pending confirmation", open: "Session open", closed: "Session closed",
    approved: "Approved", rejected: "Rejected", completed: "Completed", confirmed: "Confirmed",
    corrected: "Corrected", partially_corrected: "Partly corrected", reconciled: "Reconciled",
  }
  return <span className={`cash-status cash-status-${value}`}><i />{label[value] || value.replaceAll("_", " ")}</span>
}
export function Pagination({ page, count, onChange }: { page: number; count: number; onChange: (page: number) => void }) {
  if (page === 1 && count < 50) return null
  return <div className="cash-row cash-pagination">
    <button className="cash-secondary" disabled={page === 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} /> Previous</button>
    <span>Page {page}</span>
    <button className="cash-secondary" disabled={count < 50} onClick={() => onChange(page + 1)}>Next <ChevronRight size={16} /></button>
  </div>
}
