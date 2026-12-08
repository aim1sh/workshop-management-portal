import { useEffect, useState, useMemo } from "react"
import { Link } from "react-router-dom"
import {
  Receipt,
  RotateCw,
  Wallet,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowDownRight,
  Plus,
  CreditCard,
  Banknote,
  Coins,
  History,
  Lock,
} from "lucide-react"
import { Button, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface CashierSession {
  id: string
  session_number: string
  cashier_id: string
  cashier_name: string
  terminal_id: string
  opened_at: string
  closed_at: string | null
  opening_cash: string
  expected_cash: string
  actual_cash: string | null
  discrepancy: string | null
  discrepancy_reason: string | null
  status: "open" | "pending_approval" | "closed"
  total_cash_receipts?: string
  total_digital_receipts?: string
  total_payouts?: string
  receipt_count?: number
  payout_count?: number
  has_pos_closing?: boolean
}

interface CashierReceipt {
  id: string
  receipt_number: string
  receipt_date: string
  customer_name: string
  source_type: string
  amount: string
  payment_method: string
  status: "issued" | "reversed"
  notes: string | null
  cashier_name?: string
  reversal_status?: string | null
  reversal_id?: string | null
  reversal_requested_by?: string | null
}

interface BankAccount {
  id: string
  bank_name: string
  account_title: string
  account_last_four: string
}

const DENOMINATIONS = [
  { value: 5000, label: "5,000 Notes" },
  { value: 1000, label: "1,000 Notes" },
  { value: 500, label: "500 Notes" },
  { value: 100, label: "100 Notes" },
  { value: 50, label: "50 Notes" },
  { value: 20, label: "20 Notes" },
  { value: 10, label: "10 Notes" },
]

export function CashierTerminalPage({
  notify,
  userId,
  canApprove = false,
}: {
  notify?: (msg: string) => void
  userId?: string
  canApprove?: boolean
}) {
  const [currentSession, setCurrentSession] = useState<CashierSession | null>(null)
  const [recentReceipts, setRecentReceipts] = useState<CashierReceipt[]>([])
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [bankAccountsError, setBankAccountsError] = useState(false)
  const [allSessions, setAllSessions] = useState<CashierSession[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Modals
  const [showOpenModal, setShowOpenModal] = useState(false)
  const [showCloseModal, setShowCloseModal] = useState(false)
  const [showReceiptModal, setShowReceiptModal] = useState(false)
  const [showPayoutModal, setShowPayoutModal] = useState(false)

  // Open Shift Form
  const [openFloat, setOpenFloat] = useState("10000.00")

  // Issue Receipt Form
  const [recCustName, setRecCustName] = useState("")
  const [recAmount, setRecAmount] = useState("")
  const [recMethod, setRecMethod] = useState("cash")
  const [recSource, setRecSource] = useState("general_advance")
  const [recBankId, setRecBankId] = useState("")
  const [recRef, setRecRef] = useState("")
  const [recNotes, setRecNotes] = useState("")

  // Payout Form
  const [payRecipient, setPayRecipient] = useState("")
  const [payAmount, setPayAmount] = useState("")
  const [payType, setPayType] = useState("expense_settlement")

  // Close Shift Denominations
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({
    "5000": 0,
    "1000": 0,
    "500": 0,
    "100": 0,
    "50": 0,
    "20": 0,
    "10": 0,
    coins: 0,
  })
  const [closeVarianceReason, setCloseVarianceReason] = useState("")

  const loadTerminalData = async () => {
    setLoading(true)
    const terminalData = Promise.allSettled([
      fetchBackendApi<{ session: CashierSession | null }>("cashier/sessions/current")
        .then(({ session }) => setCurrentSession(session || null)),
      fetchBackendApi<{ receipts: CashierReceipt[] }>("cashier/receipts?limit=20")
        .then(({ receipts }) => setRecentReceipts(receipts || [])),
      fetchBackendApi<{ sessions: CashierSession[] }>("cashier/sessions?limit=10")
        .then(({ sessions }) => setAllSessions(sessions || [])),
    ])
    const bankOptions = fetchBackendApi<{ bankAccounts: BankAccount[] }>("cashier/receipt-bank-accounts")
      .then(({ bankAccounts: accounts = [] }) => {
        setBankAccounts(accounts)
        setRecBankId((selected) => accounts.some((account) => account.id === selected) ? selected : accounts[0]?.id || "")
        setBankAccountsError(false)
      })
      .catch((error) => {
        console.error("Failed to load deposit bank accounts:", error)
        setBankAccounts([])
        setRecBankId("")
        setBankAccountsError(true)
      })

    try {
      const [results] = await Promise.all([terminalData, bankOptions])
      const errors = results.filter((result) => result.status === "rejected")
      if (errors.length) {
        console.error("Failed to load cashier data:", errors)
        notify?.("Some cashier data could not be refreshed.")
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadTerminalData()
  }, [])

  // Calculate counted total from denomination sheet
  const countedCashTotal = useMemo(() => {
    let total = 0
    for (const d of DENOMINATIONS) {
      const count = denomCounts[String(d.value)] || 0
      total += d.value * count
    }
    total += Number(denomCounts.coins || 0)
    return total
  }, [denomCounts])

  // Variance vs expected
  const varianceDelta = useMemo(() => {
    const expected = Number(currentSession?.expected_cash || 0)
    return countedCashTotal - expected
  }, [countedCashTotal, currentSession])

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("cashier/sessions/open", {
        method: "POST",
        body: JSON.stringify({ openingCash: openFloat }),
      })
      if (res.ok || res.success) {
        notify?.("Shift opened successfully!")
        setShowOpenModal(false)
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to open shift.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error opening shift.")
    } finally {
      setSubmitting(false)
    }
  }

  const needsBankAccount = recMethod !== "cash"
  const canSelectBankAccount = bankAccounts.some((account) => account.id === recBankId)

  const handleIssueReceipt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!recCustName || !recAmount) {
      notify?.("Customer name and amount are required.")
      return
    }
    if (needsBankAccount && !canSelectBankAccount) {
      notify?.("Select an available deposit bank account before issuing this receipt.")
      return
    }

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("cashier/receipts", {
        method: "POST",
        body: JSON.stringify({
          sessionId: currentSession?.id,
          customerName: recCustName,
          amount: recAmount,
          paymentMethod: recMethod,
          sourceType: recSource,
          bankAccountId: recMethod !== "cash" ? recBankId : null,
          instrumentReference: recRef,
          notes: recNotes,
        }),
      })

      if (res.ok || res.success) {
        const rNum = res.receipt?.receipt_number || res.data?.receipt?.receipt_number || "PP-REC"
        notify?.(`Receipt ${rNum} issued and GL entry posted!`)
        setShowReceiptModal(false)
        setRecCustName("")
        setRecAmount("")
        setRecRef("")
        setRecNotes("")
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to issue receipt.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error issuing receipt.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payRecipient || !payAmount) {
      notify?.("Recipient and amount are required.")
      return
    }

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("cashier/payouts", {
        method: "POST",
        body: JSON.stringify({
          sessionId: currentSession?.id,
          recipientName: payRecipient,
          amount: payAmount,
          payoutType: payType,
        }),
      })

      if (res.ok || res.success) {
        notify?.("Drawer payout recorded and GL entry posted!")
        setShowPayoutModal(false)
        setPayRecipient("")
        setPayAmount("")
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to record payout.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error recording payout.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentSession) return

    if (varianceDelta !== 0 && (!closeVarianceReason || closeVarianceReason.trim().length < 10)) {
      notify?.("A mandatory explanation of at least 10 characters is required for cash variance.")
      return
    }

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi(`cashier/sessions/${currentSession.id}/close`, {
        method: "POST",
        body: JSON.stringify({
          actualCashCounted: String(countedCashTotal),
          denominationBreakdown: denomCounts,
          discrepancyReason: closeVarianceReason,
        }),
      })

      if (res.ok || res.success) {
        notify?.(res.message || res.data?.message || "Shift closed.")
        setShowCloseModal(false)
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to close shift.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error closing shift.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleApproveDiscrepancy = async (sessionId: string) => {
    try {
      const res: any = await fetchBackendApi(`cashier/sessions/${sessionId}/approve-discrepancy`, {
        method: "POST",
        body: JSON.stringify({ notes: "Variance approved by Accounts Manager" }),
      })
      if (res.ok || res.success) {
        notify?.("Discrepancy approved and variance posted to Cash Short/Over (5090)!")
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Approval rejected.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error approving discrepancy.")
    }
  }

  const handleApproveReversal = async (reversalId: string) => {
    try {
      const res: any = await fetchBackendApi(`cashier/reversals/${reversalId}/approve`, {
        method: "POST",
      })
      if (res.ok || res.success) {
        notify?.("Receipt reversal approved and reversing GL entry posted!")
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Reversal approval failed.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error approving receipt reversal.")
    }
  }

  const handleRequestReversal = async (receiptId: string) => {
    const reason = window.prompt("Enter mandatory reason for receipt reversal (min 5 characters):")
    if (!reason || reason.trim().length < 5) return

    try {
      const res: any = await fetchBackendApi(`cashier/receipts/${receiptId}/reversal`, {
        method: "POST",
        body: JSON.stringify({ reversalType: "cash_refund", reason }),
      })
      if (res.ok || res.success) {
        notify?.("Reversal requested! Submitted for Accounts Manager sign-off.")
        loadTerminalData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to request reversal.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error requesting reversal.")
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Cashier Terminal & Shift Reconciliation"
        description="Shift sessions, float declarations, multi-source collections, cash denomination counting, and reversals."
      >
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadTerminalData} disabled={loading} className="flex items-center gap-1.5 text-xs">
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </Button>
          {currentSession ? (
            <>
              <button
                onClick={() => setShowPayoutModal(true)}
                className="inline-flex items-center gap-1.5 text-xs bg-[#fdf0ef] text-[#db6e6e] hover:bg-[#fadbd9] border border-[#f8d2d0] font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
              >
                <ArrowDownRight size={14} />
                Drawer Payout
              </button>
              <button
                onClick={() => setShowReceiptModal(true)}
                className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
              >
                <Plus size={14} />
                Issue Receipt
              </button>
              <button
                onClick={() => setShowCloseModal(true)}
                className="inline-flex items-center gap-1.5 text-xs border border-[#e2e5ea] bg-white hover:bg-[#f6f7f9] text-[#292c32] font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
              >
                <Lock size={14} className="text-[#596475]" />
                Close Shift
              </button>
            </>
          ) : (
            <button
              onClick={() => setShowOpenModal(true)}
              className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3.5 py-2 rounded-lg transition-colors shadow-xs"
            >
              <Plus size={14} />
              Open Shift & Declare Float
            </button>
          )}
        </div>
      </PageHeading>

      {/* Current Active Shift Status Card */}
      {currentSession ? (
        <div className="bg-white border border-[#e9ebee] rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#edf0f3] pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#fff0e7] text-[#ee703d] flex items-center justify-center font-mono font-bold text-xs border border-[#fbd8c5]">
                POS
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[#292c32]">
                    Active Shift #{currentSession.session_number}
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]">
                    ● Open
                  </span>
                </div>
                <p className="text-xs text-[#596475] mt-0.5">
                  Cashier: <strong className="text-[#292c32]">{currentSession.cashier_name}</strong> • Opened: {new Date(currentSession.opened_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="px-3 py-1.5 rounded-lg bg-[#f9fafb] border border-[#e9ebee] text-[#596475]">
                Receipts: <strong className="text-[#292c32]">{currentSession.receipt_count || 0}</strong>
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-[#f9fafb] border border-[#e9ebee] text-[#596475]">
                Payouts: <strong className="text-[#292c32]">{currentSession.payout_count || 0}</strong>
              </span>
            </div>
          </div>

          {/* Drawer Real-Time Cash Grid */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-[#f9fafb] border border-[#e9ebee] rounded-xl p-3.5 shadow-xs">
              <span className="text-[10px] text-[#596475] font-semibold uppercase tracking-wider block">Opening Float</span>
              <div className="text-base font-bold font-mono text-[#292c32] mt-1">
                PKR {Number(currentSession.opening_cash).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-[#f4faf6] border border-[#d2ecde] rounded-xl p-3.5 shadow-xs">
              <span className="text-[10px] text-[#27936b] font-semibold uppercase tracking-wider block">+ Cash Receipts</span>
              <div className="text-base font-bold font-mono text-[#27936b] mt-1">
                PKR {Number(currentSession.total_cash_receipts || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-[#edf4fc] border border-[#cce0f5] rounded-xl p-3.5 shadow-xs">
              <span className="text-[10px] text-[#5685b8] font-semibold uppercase tracking-wider block">+ Digital / Bank</span>
              <div className="text-base font-bold font-mono text-[#5685b8] mt-1">
                PKR {Number(currentSession.total_digital_receipts || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-[#fdf0ef] border border-[#f8d2d0] rounded-xl p-3.5 shadow-xs">
              <span className="text-[10px] text-[#db6e6e] font-semibold uppercase tracking-wider block">- Cash Payouts</span>
              <div className="text-base font-bold font-mono text-[#db6e6e] mt-1">
                PKR {Number(currentSession.total_payouts || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-[#fff0e7] border border-[#fbd8c5] rounded-xl p-3.5 shadow-xs col-span-2 md:col-span-1">
              <span className="text-[10px] text-[#ee703d] font-bold uppercase tracking-wider block">Expected In Drawer</span>
              <div className="text-xl font-bold font-mono text-[#ee703d] mt-1">
                PKR {Number(currentSession.expected_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-dashed border-[#d8dce2] rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#f0f2f5] text-[#596475] flex items-center justify-center mx-auto">
            <Lock size={22} />
          </div>
          <h3 className="text-base font-bold text-[#292c32]">
            No Cashier Shift Currently Open
          </h3>
          <p className="text-xs text-[#596475] max-w-md mx-auto">
            Opening a cashier shift requires declaring physical cash float. All receipts and payouts are strictly recorded against an open session.
          </p>
          <button
            onClick={() => setShowOpenModal(true)}
            className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs"
          >
            <Plus size={14} />
            Open New Shift
          </button>
        </div>
      )}

      {/* Recent Receipts Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
            <Receipt size={18} className="text-[#ee703d]" />
            Issued Money Receipts (PP-REC)
          </h3>
          <span className="text-xs text-[#596475]">Immutable sequential records</span>
        </div>

        <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Receipt #</th>
                  <th className="py-3 px-4">Date/Time</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Source Category</th>
                  <th className="py-3 px-4">Payment Method</th>
                  <th className="py-3 px-4 text-right">Amount (PKR)</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f3]">
                {recentReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#596475] text-sm">
                      No receipts issued yet.
                    </td>
                  </tr>
                ) : (
                  recentReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                          {r.receipt_number}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                        {new Date(r.receipt_date).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-semibold text-xs text-[#292c32]">
                        {r.customer_name}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#596475] capitalize">
                        {r.source_type.replace(/_/g, " ")}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold uppercase text-xs text-[#292c32]">
                          {r.payment_method === "cash" ? (
                            <Banknote size={14} className="text-[#27936b]" />
                          ) : (
                            <CreditCard size={14} className="text-[#5685b8]" />
                          )}
                          {r.payment_method}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                        {Number(r.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                            r.status === "issued"
                              ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                              : "bg-[#fdf0ef] text-[#db6e6e] border border-[#f8d2d0]"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {r.status === "issued" && !r.reversal_status && (
                          <button
                            onClick={() => handleRequestReversal(r.id)}
                            className="text-xs text-[#db6e6e] hover:text-[#b84e4e] font-semibold"
                          >
                            Request Reversal
                          </button>
                        )}
                        {r.reversal_status === "pending" && (
                          canApprove && r.reversal_id && r.reversal_requested_by !== userId ? (
                            <button
                              onClick={() => handleApproveReversal(r.reversal_id!)}
                              className="inline-flex items-center gap-1 text-xs bg-[#bb8b25] hover:bg-[#a67a1e] text-white font-semibold px-2.5 py-1 rounded-lg transition-colors shadow-xs"
                            >
                              Approve Reversal
                            </button>
                          ) : (
                            <span className="text-xs text-[#bb8b25] italic font-medium">Reversal Pending Approval</span>
                          )
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Shift History & Manager Discrepancy Approvals */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
            <History size={18} className="text-[#5685b8]" />
            Shift Reconciliation History & Manager Approvals
          </h3>
          <span className="text-xs text-[#596475]">DEC-07 Variance Sign-off</span>
        </div>

        <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Shift #</th>
                  <th className="py-3 px-4">Cashier</th>
                  <th className="py-3 px-4">Opened</th>
                  <th className="py-3 px-4 text-right">Expected (PKR)</th>
                  <th className="py-3 px-4 text-right">Counted (PKR)</th>
                  <th className="py-3 px-4 text-right">Variance</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f3]">
                {allSessions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-[#596475] text-xs">
                      No shift records found.
                    </td>
                  </tr>
                ) : (
                  allSessions.map((sess) => (
                    <tr key={sess.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                          {sess.session_number}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#292c32]">
                        {sess.cashier_name}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                        {new Date(sess.opened_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#596475]">
                        {Number(sess.expected_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#292c32]">
                        {sess.actual_cash ? Number(sess.actual_cash).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold">
                        {sess.discrepancy && Number(sess.discrepancy) !== 0 ? (
                          <span className={Number(sess.discrepancy) < 0 ? "text-[#db6e6e]" : "text-[#27936b]"}>
                            {sess.discrepancy}
                          </span>
                        ) : (
                          <span className="text-[#596475]">0.00</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                            sess.status === "closed"
                              ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                              : sess.status === "pending_approval"
                              ? "bg-[#fcf4e3] text-[#bb8b25] border border-[#f4dfb5]"
                              : "bg-[#edf4fc] text-[#5685b8] border border-[#cce0f5]"
                          }`}
                        >
                          {sess.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {sess.status === "pending_approval" && canApprove && sess.cashier_id !== userId && (
                          sess.has_pos_closing ? (
                            <Link
                              to="/approvals?category=cash_discrepancy"
                              className="inline-flex items-center gap-1 text-xs bg-[#bb8b25] hover:bg-[#a67a1e] text-white font-semibold px-2.5 py-1 rounded-lg transition-colors shadow-xs"
                            >
                              Review in Approvals
                            </Link>
                          ) : (
                            <button
                              onClick={() => handleApproveDiscrepancy(sess.id)}
                              className="inline-flex items-center gap-1 text-xs bg-[#bb8b25] hover:bg-[#a67a1e] text-white font-semibold px-2.5 py-1 rounded-lg transition-colors shadow-xs"
                            >
                              Approve Variance
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Open Shift */}
      {showOpenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <Wallet size={20} className="text-[#ee703d]" />
                Open Cashier Shift
              </h3>
              <button
                onClick={() => setShowOpenModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#596475]">
              Declare physical cash float handed over from the dealership safe.
            </p>

            <form onSubmit={handleOpenShift} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Opening Float Amount (PKR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={openFloat}
                  onChange={(e) => setOpenFloat(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-lg font-mono font-bold bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowOpenModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Opening..." : "Confirm & Open Shift"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Issue Receipt */}
      {showReceiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <Plus size={20} className="text-[#ee703d]" />
                Issue Money Receipt (PP-REC)
              </h3>
              <button
                onClick={() => setShowReceiptModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleIssueReceipt} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Customer / Payer Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tariq Mehmood"
                  value={recCustName}
                  onChange={(e) => setRecCustName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#292c32] mb-1">
                    Amount (PKR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm font-mono font-bold bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#292c32] mb-1">
                    Source Category
                  </label>
                  <select
                    value={recSource}
                    onChange={(e) => setRecSource(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  >
                    <option value="general_advance">Customer Advance</option>
                    <option value="mechanical_invoice">Mechanical Repair Invoice</option>
                    <option value="parts_counter">Parts Counter Sale</option>
                    <option value="sales_booking_deposit">Vehicle Booking Deposit</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Payment Instrument
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {["cash", "card", "ibft", "pay_order", "bank_draft"].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRecMethod(m)}
                      aria-pressed={recMethod === m}
                      className={`choice-button py-2 px-2 rounded-lg border text-xs font-semibold uppercase transition-all ${
                        recMethod === m
                          ? "border-[#ee703d] bg-[#fff0e7] text-[#8d3214] shadow-xs"
                          : "border-[#e2e5ea] bg-white text-[#596475] hover:bg-[#f6f7f9]"
                      }`}
                    >
                      {recMethod === m && <CheckCircle2 size={14} aria-hidden="true" />}
                      {m.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>

              {needsBankAccount && (
                <div>
                  <label htmlFor="receipt-bank-account" className="block text-xs font-semibold text-[#292c32] mb-1">
                    Deposit Bank Account
                  </label>
                  <select
                    id="receipt-bank-account"
                    value={recBankId}
                    disabled={!bankAccounts.length}
                    required
                    onChange={(e) => setRecBankId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  >
                    {!bankAccounts.length && <option value="">No deposit account available</option>}
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bank_name} · {b.account_title} · ending in {b.account_last_four}
                      </option>
                    ))}
                  </select>
                  {!bankAccounts.length && (
                    <p role="status" className="mt-1 text-xs text-[#842222]">
                      {loading ? "Loading deposit accounts…" : bankAccountsError
                        ? "Deposit accounts could not be loaded. Close this form and try Refresh."
                        : "No active deposit accounts are configured for this dealership."}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Notes / Instrument Ref
                </label>
                <input
                  type="text"
                  placeholder="e.g. Card Authorization code / Cheque number"
                  value={recRef}
                  onChange={(e) => setRecRef(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowReceiptModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting || (needsBankAccount && !canSelectBankAccount)}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Issuing..." : "Confirm & Issue Receipt"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Close Shift with Interactive Denomination Counter */}
      {showCloseModal && currentSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <Coins size={20} className="text-[#bb8b25]" />
                Shift Cash Denomination Sheet & Close
              </h3>
              <button
                onClick={() => setShowCloseModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#596475]">
              Count and enter the physical currency notes in the drawer. The system compares the physical total against the expected cash.
            </p>

            <form onSubmit={handleCloseShift} className="space-y-4">
              <div className="bg-[#f9fafb] p-4 rounded-xl border border-[#e9ebee] space-y-2">
                <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold text-[#596475] uppercase tracking-wider pb-1.5 border-b border-[#edf0f3]">
                  <span>Denomination</span>
                  <span className="text-right">Count & Total</span>
                </div>

                {DENOMINATIONS.map((d) => {
                  const count = denomCounts[String(d.value)] || 0
                  const lineTotal = d.value * count
                  return (
                    <div key={d.value} className="flex items-center justify-between gap-4 text-sm py-0.5">
                      <span className="font-semibold text-xs text-[#292c32]">
                        PKR {d.value.toLocaleString()}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          value={count || ""}
                          placeholder="0"
                          onChange={(e) =>
                            setDenomCounts({
                              ...denomCounts,
                              [String(d.value)]: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-20 px-2 py-1 border border-[#d8dce2] rounded text-right font-mono text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d]"
                        />
                        <span className="w-28 text-right font-mono font-bold text-xs text-[#292c32]">
                          PKR {lineTotal.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )
                })}

                <div className="flex items-center justify-between gap-4 text-sm pt-2 border-t border-[#edf0f3]">
                  <span className="font-semibold text-xs text-[#292c32]">
                    Coins & Change
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={denomCounts.coins || ""}
                      placeholder="0"
                      onChange={(e) =>
                        setDenomCounts({
                          ...denomCounts,
                          coins: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="w-20 px-2 py-1 border border-[#d8dce2] rounded text-right font-mono text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d]"
                    />
                    <span className="w-28 text-right font-mono font-bold text-xs text-[#292c32]">
                      PKR {(denomCounts.coins || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Comparison Summary */}
              <div className="grid grid-cols-3 gap-3 p-3.5 bg-[#f8f9fa] border border-[#e2e5ea] rounded-xl text-xs">
                <div>
                  <span className="text-[10px] text-[#596475] uppercase font-semibold tracking-wider block">System Expected</span>
                  <div className="text-sm font-bold font-mono text-[#292c32] mt-0.5">
                    PKR {Number(currentSession.expected_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-[#596475] uppercase font-semibold tracking-wider block">Physical Counted</span>
                  <div className="text-sm font-bold font-mono text-[#27936b] mt-0.5">
                    PKR {countedCashTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-[#596475] uppercase font-semibold tracking-wider block">Discrepancy (Delta)</span>
                  <div
                    className={`text-sm font-bold font-mono mt-0.5 ${
                      varianceDelta === 0
                        ? "text-[#27936b]"
                        : varianceDelta < 0
                        ? "text-[#db6e6e]"
                        : "text-[#bb8b25]"
                    }`}
                  >
                    PKR {varianceDelta.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              {varianceDelta !== 0 && (
                <div className="space-y-1.5 bg-[#fdf0ef] border border-[#f8d2d0] rounded-xl p-3">
                  <label className="block text-xs font-semibold text-[#db6e6e] flex items-center gap-1.5">
                    <AlertTriangle size={14} />
                    Mandatory Discrepancy Explanation (&gt;= 10 chars) *
                  </label>
                  <textarea
                    required
                    minLength={10}
                    rows={2}
                    placeholder="Provide detailed explanation for cashier shortage or overage..."
                    value={closeVarianceReason}
                    onChange={(e) => setCloseVarianceReason(e.target.value)}
                    className="w-full px-3 py-2 border border-[#f8cfcf] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#db6e6e]"
                  />
                  <p className="text-[11px] text-[#8c3535]">
                    Variance shifts require Accounts Manager sign-off before write-off to Cash Short/Over (5090).
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowCloseModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Closing..." : "Submit Shift Close"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Drawer Payout */}
      {showPayoutModal && currentSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <ArrowDownRight size={20} className="text-[#db6e6e]" />
                Cashier Drawer Cash Payout
              </h3>
              <button
                onClick={() => setShowPayoutModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordPayout} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Recipient Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Courier boy, Petty cash vendor"
                  value={payRecipient}
                  onChange={(e) => setPayRecipient(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Payout Amount (PKR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm font-mono font-bold bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Payout Type
                </label>
                <select
                  value={payType}
                  onChange={(e) => setPayType(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                >
                  <option value="expense_settlement">Operating Expense Settlement</option>
                  <option value="safe_drop">Safe Drop (Transfer to Safe Cash)</option>
                  <option value="cash_refund">Customer Cash Refund</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowPayoutModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#db6e6e] hover:bg-[#c95858] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Processing..." : "Confirm Drawer Payout"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default CashierTerminalPage
