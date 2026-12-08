export type Method = "cash" | "card" | "bank_transfer" | "cheque" | "other"
export const methods: Record<Method, string> = {
  cash: "Cash", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other external",
}
export const sources: Record<string, string> = { service: "Workshop service", counter_sale: "Parts counter sale", invoice: "Invoice" }

export interface Tender {
  id: string
  amount: string
  payment_method: Method
  reference_num: string | null
  cash_tendered?: string | null
  cash_change?: string | null
  corrected?: string
  receipt_number?: string
  paid_at?: string
}
export interface Invoice {
  id: string
  reference: string
  status: string
  subtotal: string
  discount_amount: string
  tax_amount: string
  total: string
  amount_paid: string
  balance: string
  pending_amount: string
  source: string
  source_reference: string
  counter_status?: string
  customer: string
  registration?: string
  currency_code: string
}
export interface InvoiceDetail extends Invoice {
  lines: { description: string; quantity: string; unit_price: string; discount_pct: string; line_total: string }[]
  payments: Tender[]
}
export interface Receipt {
  id: string
  receipt_number: string
  amount: string
  remaining_balance: string
  issued_at: string
  status?: string
  snapshot: {
    business: string; currency: string; timezone: string; cashier: string; register: string
    customer: string; invoiceReference: string; source: string; sourceReference: string; registration?: string
  }
  payments?: Tender[]
}
export interface Totals {
  opening_cash: string
  cash_receipts: string
  non_cash: string
  legacy_payouts?: string
  cash_in: string
  cash_out: string
  cash_refunds: string
  non_cash_refunds: string
  pending_count: number
  expected_cash: string
}
export interface Closing {
  id: string
  revision: number
  counted_cash: string
  expected_cash: string
  variance: string
  approval_status: "pending" | "approved" | "rejected" | null
  reason?: string
  decision_reason?: string
  decided_at?: string
  decided_by_name?: string
  submitted_at: string
  denominations?: Record<string, number>
}
export interface SessionRow {
  id: string
  cashier_id: string
  cashier_name: string
  business_name: string
  register_name: string
  opening_cash: string
  opened_at: string
  closed_at: string | null
  expected_cash?: string
  counted_cash?: string
  variance?: string
  approval_status?: Closing["approval_status"]
}
export interface Session extends SessionRow {
  totals: Totals
  closings: Closing[]
}
export interface Register { id: string; code: string; name: string; occupied: boolean }
export interface Workspace {
  business: { name: string; currency_code: string; timezone: string }
  employee: string
  session: Session | null
  registers: Register[]
}
export interface Pending {
  id: string
  status: string
  amount: string
  method: Method
  external_reference: string
  invoice_reference: string
  cashier_name: string
  cashier_id: string
  receipt_id?: string
  receipt_number?: string
  created_at: string
  reason?: string
}
export type Kind = "refund" | "reversal" | "cash_in" | "cash_out"
export const requestKinds: Record<Kind, string> = { refund: "Refund", reversal: "Payment reversal", cash_in: "Cash in", cash_out: "Cash out" }
export interface Correction {
  id: string
  kind: Kind
  amount: string
  status: string
  requested_by: string
  requester: string
  created_at: string
  reason: string
  supporting_reference: string
  approval_id: string
  invoice_reference?: string
  receipt_number?: string
  payment_method?: Method
  decision_reason?: string
  decider?: string
  execution_reference?: string
  applied_at?: string
}
export interface JournalEntry {
  id: string; source_type: string; source_id: string; session_id: string; invoice_reference?: string
  debit_account: string; debit_name: string; credit_account: string; credit_name: string; amount: string; posted_at: string
}
export interface Items<T> { items: T[] }

export const minor = (value: string | number) => Math.round(Number(value) * 100)
export const decimal = (amount: number) => (amount / 100).toFixed(2)
export const currency = (value: string | number, code: string) =>
  new Intl.NumberFormat("en-PK", { style: "currency", currency: code, currencyDisplay: "code", minimumFractionDigits: Number(value) % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(Number(value))
export const dateTime = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value))
