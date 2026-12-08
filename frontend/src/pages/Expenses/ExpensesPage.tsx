import { useEffect, useState, useMemo } from "react"
import {
  Wallet,
  Plus,
  RotateCw,
  Clock,
  Truck,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from "lucide-react"
import { Button, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface ExpenseItem {
  id: string
  reference: string
  description: string
  amount: string
  expense_date: string
  status: "recorded" | "pending_approval" | "approved" | "rejected" | "partially_paid" | "paid"
  payment_status: "unpaid" | "partially_paid" | "paid"
  amount_paid: string
  department_code: string
  vendor_id: string | null
  vendor_name: string | null
  recorded_by: string
  recorded_by_name: string | null
  account_code: string | null
  account_name: string | null
  notes: string | null
  created_at: string
}

interface VendorPayable {
  id: string
  bill_number: string
  bill_date: string
  due_date: string | null
  total_amount: string
  amount_paid: string
  status: "unpaid" | "partially_paid" | "paid"
  vendor_id: string
  vendor_name: string
  vendor_phone: string | null
  notes: string | null
}

interface SupplierItem {
  id: string
  name: string
  phone: string | null
}

export function ExpensesPage({ notify }: { notify?: (msg: string) => void }) {
  const [activeTab, setActiveTab] = useState<"expenses" | "payables">("expenses")
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [payables, setPayables] = useState<VendorPayable[]>([])
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([])
  const [loading, setLoading] = useState(false)
  const [filterStatus, setFilterStatus] = useState<string>("all")

  // Modal states
  const [showNewModal, setShowNewModal] = useState(false)
  const [showSettleModal, setShowSettleModal] = useState(false)
  const [selectedPayable, setSelectedPayable] = useState<VendorPayable | null>(null)

  // Form states - New Expense
  const [formDesc, setFormDesc] = useState("")
  const [formAmount, setFormAmount] = useState("")
  const [formVendorId, setFormVendorId] = useState("")
  const [formDept, setFormDept] = useState("DEP-ACC")
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10))
  const [formNotes, setFormNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)

  // Form states - Settle Bill
  const [settleAmount, setSettleAmount] = useState("")
  const [settleMethod, setSettleMethod] = useState<"bank" | "safe">("bank")
  const [settleNotes, setSettleNotes] = useState("")

  const loadData = async () => {
    setLoading(true)
    try {
      const [expRes, payRes, supRes]: any = await Promise.all([
        fetchBackendApi("expenses"),
        fetchBackendApi("expenses/payables"),
        fetchBackendApi("suppliers").catch(() => ({ items: [] })),
      ])

      const expList = expRes?.expenses || expRes?.data?.expenses
      if (expList) setExpenses(expList)

      const payList = payRes?.payables || payRes?.data?.payables
      if (payList) setPayables(payList)

      const supList = supRes?.suppliers || supRes?.items || supRes?.data?.suppliers || (Array.isArray(supRes) ? supRes : [])
      if (supList && Array.isArray(supList)) setSuppliers(supList)
    } catch (err) {
      console.error("Failed to load expenses data:", err)
      notify?.("Failed to refresh expenses and payables.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formDesc || !formAmount) {
      notify?.("Please enter description and amount.")
      return
    }

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("expenses", {
        method: "POST",
        body: JSON.stringify({
          description: formDesc,
          amount: formAmount,
          vendorId: formVendorId || null,
          departmentCode: formDept,
          expenseDate: formDate,
          notes: formNotes,
        }),
      })

      if (res.ok || res.success) {
        notify?.(res.message || res.data?.message || "Expense recorded successfully!")
        setShowNewModal(false)
        setFormDesc("")
        setFormAmount("")
        setFormVendorId("")
        setFormNotes("")
        loadData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to record expense.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error submitting expense.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleApproveExpense = async (id: string) => {
    try {
      const res: any = await fetchBackendApi(`expenses/${id}/approve`, {
        method: "POST",
        body: JSON.stringify({ notes: "Approved via Web Portal" }),
      })
      if (res.ok || res.success) {
        notify?.("Expense approved and accrual journal entry posted!")
        loadData()
      } else {
        notify?.(res.message || res.data?.message || "Approval rejected by compliance rules.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error approving expense.")
    }
  }

  const handleRejectExpense = async (id: string) => {
    const reason = window.prompt("Enter mandatory reason for rejecting this claim (min 5 characters):")
    if (!reason || reason.trim().length < 5) {
      notify?.("Rejection cancelled: reason must be at least 5 characters.")
      return
    }
    try {
      const res: any = await fetchBackendApi(`expenses/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      })
      if (res.ok || res.success) {
        notify?.("Expense rejected.")
        loadData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to reject expense.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error rejecting expense.")
    }
  }

  const handleSettlePayable = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPayable || !settleAmount) return

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi(`expenses/payables/${selectedPayable.id}/settle`, {
        method: "POST",
        body: JSON.stringify({
          paymentAmount: settleAmount,
          paymentMethod: settleMethod,
          notes: settleNotes,
        }),
      })

      if (res.ok || res.success) {
        notify?.("Vendor bill settlement posted to GL!")
        setShowSettleModal(false)
        setSelectedPayable(null)
        setSettleAmount("")
        setSettleNotes("")
        loadData()
      } else {
        notify?.(res.message || res.data?.message || "Settlement failed.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error settling bill.")
    } finally {
      setSubmitting(false)
    }
  }

  const filteredExpenses = useMemo(() => {
    if (filterStatus === "all") return expenses
    return expenses.filter((e) => e.status === filterStatus)
  }, [expenses, filterStatus])

  const stats = useMemo(() => {
    const totalExp = expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0)
    const pendingCount = expenses.filter((e) => e.status === "pending_approval").length
    const totalPayable = payables.reduce((acc, p) => acc + (Number(p.total_amount || 0) - Number(p.amount_paid || 0)), 0)
    return { totalExp, pendingCount, totalPayable }
  }, [expenses, payables])

  return (
    <div className="space-y-6">
      <PageHeading
        title="Operating Expenses & Vendor Payables"
        description="Tiered expense approvals, accrual vendor bills (Dr Expense / Cr AP), and cash/bank settlements."
      >
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadData} disabled={loading} className="flex items-center gap-1.5 text-xs">
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </Button>
          <button
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
          >
            <Plus size={14} />
            Record Operating Bill
          </button>
        </div>
      </PageHeading>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#e9ebee] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#596475] text-[10px] font-semibold uppercase tracking-wider">
            <span>Total Recorded Bills</span>
            <Wallet size={16} className="text-[#27936b]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#292c32]">
            PKR {stats.totalExp.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-xs text-[#596475] mt-1">{expenses.length} claims registered</p>
        </div>

        <div className="bg-white border border-[#e9ebee] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#596475] text-[10px] font-semibold uppercase tracking-wider">
            <span>Pending Approvals</span>
            <Clock size={16} className="text-[#bb8b25]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#bb8b25]">
            {stats.pendingCount}
          </div>
          <p className="text-xs text-[#596475] mt-1">Tiered approval routing (&gt;25k Mgr, &gt;50k Director)</p>
        </div>

        <div className="bg-white border border-[#e9ebee] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[#596475] text-[10px] font-semibold uppercase tracking-wider">
            <span>Accounts Payable Outstanding</span>
            <Truck size={16} className="text-[#5685b8]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#5685b8]">
            PKR {stats.totalPayable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-xs text-[#596475] mt-1">GL Account 2010 (Vendor Subledger)</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#e9ebee] pb-3 overflow-x-auto">
        <button
          onClick={() => setActiveTab("expenses")}
          aria-pressed={activeTab === "expenses"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeTab === "expenses"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <span>Operating Expenses & Bills</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              activeTab === "expenses" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {expenses.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab("payables")}
          aria-pressed={activeTab === "payables"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeTab === "payables"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <span>Vendor Payables Subledger</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              activeTab === "payables" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {payables.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Expenses List */}
      {activeTab === "expenses" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {["all", "pending_approval", "approved", "paid", "rejected"].map((s) => (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  aria-pressed={filterStatus === s}
                  className={`choice-button px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                    filterStatus === s
                      ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                      : "bg-[#f5f6f8] text-[#596475] hover:bg-[#ebeef2] border border-[#e2e5ea]"
                  }`}
                >
                  {s.replace("_", " ")}
                </button>
              ))}
            </div>
            <span className="text-xs text-[#596475]">Showing {filteredExpenses.length} items</span>
          </div>

          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                  <tr>
                    <th className="py-3 px-4">Bill Ref</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4 text-right">Amount (PKR)</th>
                    <th className="py-3 px-4 text-center">Approval Status</th>
                    <th className="py-3 px-4 text-center">Payment Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf0f3]">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#596475] text-sm">
                        No expenses found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-[#fafbfc] transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                            {exp.reference}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                          {exp.expense_date}
                        </td>
                        <td className="py-3 px-4 text-[#292c32]">
                          <div className="font-semibold text-xs text-[#292c32]">{exp.description}</div>
                          <div className="text-xs text-[#596475] mt-0.5">Submitted by: {exp.recorded_by_name || "Staff"}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#596475] font-medium">
                          {exp.vendor_name || <span className="text-[#596475] italic font-normal">None</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                          {Number(exp.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                              exp.status === "approved"
                                ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                                : exp.status === "pending_approval"
                                ? "bg-[#fcf4e3] text-[#bb8b25] border border-[#f4dfb5]"
                                : exp.status === "paid" || exp.status === "partially_paid"
                                ? "bg-[#edf4fc] text-[#5685b8] border border-[#cce0f5]"
                                : "bg-[#fdf0ef] text-[#db6e6e] border border-[#f8d2d0]"
                            }`}
                          >
                            {exp.status === "approved" && <CheckCircle2 size={12} />}
                            {exp.status === "pending_approval" && <Clock size={12} />}
                            {exp.status === "rejected" && <AlertCircle size={12} />}
                            {exp.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                              exp.payment_status === "paid"
                                ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                                : exp.payment_status === "partially_paid"
                                ? "bg-[#edf4fc] text-[#5685b8] border border-[#cce0f5]"
                                : "bg-[#f5f6f8] text-[#596475] border border-[#e2e5ea]"
                            }`}
                          >
                            {exp.payment_status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {exp.status === "pending_approval" ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleApproveExpense(exp.id)}
                                title="Approve Claim (Anti-Self-Approval Enforced)"
                                className="inline-flex items-center gap-1 text-xs bg-[#27936b] hover:bg-[#207957] text-white font-semibold px-2.5 py-1 rounded-lg transition-colors shadow-xs"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleRejectExpense(exp.id)}
                                title="Reject Claim"
                                className="inline-flex items-center gap-1 text-xs bg-[#fdf0ef] text-[#db6e6e] hover:bg-[#fadbd9] border border-[#f8d2d0] font-semibold px-2.5 py-1 rounded-lg transition-colors"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#596475]">—</span>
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
      )}

      {/* Tab 2: Vendor Payables Subledger */}
      {activeTab === "payables" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                  <tr>
                    <th className="py-3 px-4">Bill #</th>
                    <th className="py-3 px-4">Vendor</th>
                    <th className="py-3 px-4">Bill Date</th>
                    <th className="py-3 px-4 text-right">Total (PKR)</th>
                    <th className="py-3 px-4 text-right">Paid (PKR)</th>
                    <th className="py-3 px-4 text-right">Balance Due</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf0f3]">
                  {payables.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#596475] text-sm">
                        No vendor payables currently outstanding.
                      </td>
                    </tr>
                  ) : (
                    payables.map((p) => {
                      const balance = Number(p.total_amount) - Number(p.amount_paid)
                      return (
                        <tr key={p.id} className="hover:bg-[#fafbfc] transition-colors">
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                              {p.bill_number}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-xs text-[#292c32]">
                            {p.vendor_name}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                            {p.bill_date}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-[#292c32]">
                            {Number(p.total_amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-[#27936b] font-medium">
                            {Number(p.amount_paid).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#bb8b25]">
                            {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize ${
                                p.status === "paid"
                                  ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                                  : p.status === "partially_paid"
                                  ? "bg-[#edf4fc] text-[#5685b8] border border-[#cce0f5]"
                                  : "bg-[#fcf4e3] text-[#bb8b25] border border-[#f4dfb5]"
                              }`}
                            >
                              {p.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {balance > 0 ? (
                              <button
                                onClick={() => {
                                  setSelectedPayable(p)
                                  setSettleAmount(String(balance))
                                  setShowSettleModal(true)
                                }}
                                className="inline-flex items-center gap-1 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-1.5 rounded-lg transition-colors shadow-xs ml-auto"
                              >
                                Settle Bill
                              </button>
                            ) : (
                              <span className="text-xs text-[#27936b] font-medium">Fully Paid</span>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record Operating Bill */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <Wallet size={20} className="text-[#ee703d]" />
                Record Operating Expense / Bill
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateExpense} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Electricity bill, Workshop cleaning supplies"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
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
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm font-mono bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#292c32] mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#292c32] mb-1">
                    Vendor / Supplier
                  </label>
                  <select
                    value={formVendorId}
                    onChange={(e) => setFormVendorId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  >
                    <option value="">None (General Staff Claim)</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#292c32] mb-1">
                    Department
                  </label>
                  <select
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                  >
                    <option value="DEP-ACC">Accounts & Finance</option>
                    <option value="DEP-MEC">Mechanical Workshop</option>
                    <option value="DEP-PRT">Spare Parts</option>
                    <option value="DEP-SLS">Vehicle Sales</option>
                  </select>
                </div>
              </div>

              <div className="bg-[#fff8f0] border border-[#fcd5c0] rounded-xl p-3.5 text-xs text-[#8c4c23] space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-[#8d3214]">
                  <ShieldCheck size={14} />
                  Tiered Approval Thresholds & Accrual Rules
                </div>
                <p>
                  • ≤ PKR 25,000: Auto-approved for Accounts Managers & Directors (Dr Expense / Cr AP).
                </p>
                <p>• &gt; PKR 25,000 to PKR 50,000: Routes to Accounts Manager approval queue.</p>
                <p>• &gt; PKR 50,000: Requires Managing Director authorization.</p>
                <p>• Anti-self-approval strictly enforced: Submitter cannot approve their own claim.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional context or invoice particulars..."
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowNewModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Recording..." : "Record Bill"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Settle Vendor Bill */}
      {showSettleModal && selectedPayable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0f3] pb-3">
              <h3 className="text-lg font-bold text-[#292c32] flex items-center gap-2">
                <Landmark size={20} className="text-[#5685b8]" />
                Settle Vendor Bill
              </h3>
              <button
                onClick={() => setShowSettleModal(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#596475] hover:text-[#292c32] hover:bg-[#f6f7f9] transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSettlePayable} className="space-y-4">
              <div className="bg-[#f8f9fa] border border-[#e2e5ea] p-3.5 rounded-xl text-xs space-y-1.5">
                <div>
                  <span className="text-[#596475]">Bill Number:</span>{" "}
                  <span className="font-mono font-bold text-[#292c32]">{selectedPayable.bill_number}</span>
                </div>
                <div>
                  <span className="text-[#596475]">Vendor:</span>{" "}
                  <span className="font-semibold text-[#292c32]">{selectedPayable.vendor_name}</span>
                </div>
                <div>
                  <span className="text-[#596475]">Outstanding Balance:</span>{" "}
                  <span className="font-mono font-bold text-[#bb8b25]">
                    PKR{" "}
                    {(
                      Number(selectedPayable.total_amount) - Number(selectedPayable.amount_paid)
                    ).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Settlement Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSettleMethod("bank")}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      settleMethod === "bank"
                        ? "border-[#ee703d] bg-[#fff0e7] text-[#8d3214] shadow-xs"
                        : "border-[#e2e5ea] bg-white text-[#596475] hover:bg-[#f6f7f9]"
                    }`}
                  >
                    <Landmark size={14} />
                    Bank Account (1012)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettleMethod("safe")}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      settleMethod === "safe"
                        ? "border-[#ee703d] bg-[#fff0e7] text-[#8d3214] shadow-xs"
                        : "border-[#e2e5ea] bg-white text-[#596475] hover:bg-[#f6f7f9]"
                    }`}
                  >
                    <Wallet size={14} />
                    Safe Cash (1010)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Payment Amount (PKR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  max={Number(selectedPayable.total_amount) - Number(selectedPayable.amount_paid)}
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm font-mono font-bold bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#292c32] mb-1">
                  Cheque / Transaction Reference
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cheque # 882039 or IBFT ref"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d8dce2] rounded-lg text-sm bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              <div className="text-xs text-[#355f8f] bg-[#edf4fc] p-3 rounded-lg border border-[#cce0f5]">
                <strong>Double-Entry Effect:</strong> Debit Accounts Payable (2010), Credit{" "}
                {settleMethod === "bank" ? "Bank Current A/C (1012)" : "Safe Cash (1010)"}.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setShowSettleModal(false)} type="button">
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-4 py-2 rounded-lg transition-colors shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Settling..." : "Post Settlement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default ExpensesPage
