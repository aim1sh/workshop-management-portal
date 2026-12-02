import { useEffect, useState } from "react"
import {
  Scale,
  RotateCw,
  Printer,
  Download,
  CheckCircle2,
  FileText,
} from "lucide-react"
import { Button, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface TrialBalanceReport {
  dealershipId: string
  startDate: string | null
  endDate: string | null
  grandTotalDebit: string
  grandTotalCredit: string
  isBalanced: boolean
  delta: string
  accounts: Array<{
    accountId: string
    accountCode: string
    accountName: string
    accountType: string
    departmentCode: string | null
    isActive: boolean
    totalDebit: string
    totalCredit: string
    netDebit: string
    netCredit: string
  }>
}

interface ProfitLossReport {
  dealershipId: string
  startDate: string | null
  endDate: string | null
  revenue: {
    items: Array<{ account_code: string; account_name: string; department_code: string; amount: string }>
    total: string
  }
  cogs: {
    items: Array<{ account_code: string; account_name: string; department_code: string; amount: string }>
    total: string
  }
  grossProfit: string
  expenses: {
    items: Array<{ account_code: string; account_name: string; department_code: string; amount: string }>
    total: string
  }
  netProfit: string
}

interface BalanceSheetReport {
  dealershipId: string
  asOfDate: string
  assets: {
    items: Array<{ account_code: string; account_name: string; balance: string }>
    total: string
  }
  liabilities: {
    items: Array<{ account_code: string; account_name: string; balance: string }>
    total: string
  }
  equity: {
    items: Array<{ account_code: string; account_name: string; balance: string }>
    total: string
    currentPeriodProfit: string
  }
  totalLiabilitiesAndEquity: string
  isBalanced: boolean
  delta: string
}

interface SubledgerStatement {
  dealershipId: string
  accountCode: string
  isDebitNormal: boolean
  totalTransactions: number
  finalRunningBalance: string
  transactions: Array<{
    entryDate: string
    entryNumber: string
    referenceType: string
    narration: string
    partyType: string | null
    partyId: string | null
    partyName: string | null
    description: string | null
    debit: string
    credit: string
    runningBalance: string
  }>
}

export function FinancialReportsPage({ notify }: { notify?: (msg: string) => void }) {
  const [activeTab, setActiveTab] = useState<"trial_balance" | "profit_loss" | "balance_sheet" | "subledger">("trial_balance")
  const [loading, setLoading] = useState(false)

  // Filters
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [subledgerAccount, setSubledgerAccount] = useState<"1050" | "2010">("1050")

  // Report States
  const [trialBalance, setTrialBalance] = useState<TrialBalanceReport | null>(null)
  const [profitLoss, setProfitLoss] = useState<ProfitLossReport | null>(null)
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetReport | null>(null)
  const [subledger, setSubledger] = useState<SubledgerStatement | null>(null)

  const loadReport = async () => {
    setLoading(true)
    try {
      const queryParams = new URLSearchParams()
      if (startDate) queryParams.set("startDate", startDate)
      if (endDate) queryParams.set("endDate", endDate)
      const qStr = queryParams.toString() ? `?${queryParams.toString()}` : ""

      if (activeTab === "trial_balance") {
        const res: any = await fetchBackendApi(`accounts/reports/trial-balance${qStr}`)
        const rep = res?.report || res?.data?.report
        if (rep) setTrialBalance(rep)
      } else if (activeTab === "profit_loss") {
        const res: any = await fetchBackendApi(`accounts/reports/profit-loss${qStr}`)
        const rep = res?.report || res?.data?.report
        if (rep) setProfitLoss(rep)
      } else if (activeTab === "balance_sheet") {
        const asOfStr = endDate ? `?asOfDate=${endDate}` : ""
        const res: any = await fetchBackendApi(`accounts/reports/balance-sheet${asOfStr}`)
        const rep = res?.report || res?.data?.report
        if (rep) setBalanceSheet(rep)
      } else if (activeTab === "subledger") {
        const subParams = new URLSearchParams()
        subParams.set("accountCode", subledgerAccount)
        if (startDate) subParams.set("startDate", startDate)
        if (endDate) subParams.set("endDate", endDate)
        const res: any = await fetchBackendApi(`accounts/reports/subledger?${subParams.toString()}`)
        const rep = res?.report || res?.data?.report
        if (rep) setSubledger(rep)
      }
    } catch (err) {
      console.error("Failed to load financial report:", err)
      notify?.("Error generating financial report.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReport()
  }, [activeTab, subledgerAccount])

  const handlePrint = () => {
    window.print()
  }

  const handleExportCSV = () => {
    let csvContent = "data:text/csv;charset=utf-8,"
    if (activeTab === "trial_balance" && trialBalance) {
      csvContent += "Account Code,Account Name,Category,Total Debit,Total Credit,Net Debit,Net Credit\n"
      for (const a of trialBalance.accounts) {
        csvContent += `"${a.accountCode}","${a.accountName}","${a.accountType}",${a.totalDebit},${a.totalCredit},${a.netDebit},${a.netCredit}\n`
      }
      csvContent += `GRAND TOTAL,,,${trialBalance.grandTotalDebit},${trialBalance.grandTotalCredit},,\n`
    } else if (activeTab === "subledger" && subledger) {
      csvContent += "Date,Voucher Number,Type,Party,Narration,Debit,Credit,Running Balance\n"
      for (const t of subledger.transactions) {
        csvContent += `"${t.entryDate}","${t.entryNumber}","${t.referenceType}","${t.partyName || ""}","${t.narration}",${t.debit},${t.credit},${t.runningBalance}\n`
      }
    }
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement("a")
    link.setAttribute("href", encodedUri)
    link.setAttribute("download", `${activeTab}_report.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Financial Statements & Ledger Reports"
        description="Real-time trial balance, departmental P&L, balance sheet, and customer/vendor subsidiary ledgers."
      >
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadReport} disabled={loading} className="flex items-center gap-1.5 text-xs">
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Recompute
          </Button>
          <Button variant="secondary" onClick={handleExportCSV} className="flex items-center gap-1.5 text-xs">
            <Download size={14} />
            Export CSV
          </Button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-[#e2e5ea] bg-white hover:bg-[#f6f7f9] text-[#292c32] transition-colors shadow-xs"
          >
            <Printer size={14} className="text-[#596475]" />
            Print Statement
          </button>
        </div>
      </PageHeading>

      {/* Date Filters & Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e9ebee] pb-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab("trial_balance")}
            aria-pressed={activeTab === "trial_balance"}
            className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "trial_balance"
                ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
            }`}
          >
            Trial Balance
          </button>
          <button
            onClick={() => setActiveTab("profit_loss")}
            aria-pressed={activeTab === "profit_loss"}
            className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "profit_loss"
                ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
            }`}
          >
            Profit & Loss (P&L)
          </button>
          <button
            onClick={() => setActiveTab("balance_sheet")}
            aria-pressed={activeTab === "balance_sheet"}
            className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "balance_sheet"
                ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
            }`}
          >
            Balance Sheet
          </button>
          <button
            onClick={() => setActiveTab("subledger")}
            aria-pressed={activeTab === "subledger"}
            className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "subledger"
                ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
            }`}
          >
            Subsidiary Ledgers (AR/AP)
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-[#596475] font-medium">Period:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 border border-[#d8dce2] rounded-lg text-xs bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
          />
          <span className="text-[#596475]">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 border border-[#d8dce2] rounded-lg text-xs bg-white text-[#292c32] focus:outline-hidden focus:border-[#ee703d] focus:ring-1 focus:ring-[#ee703d]/20 transition-all"
          />
          <button
            onClick={loadReport}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] hover:bg-[#fde7db] transition-colors"
          >
            Apply
          </button>
        </div>
      </div>

      {/* Tab 1: Trial Balance */}
      {activeTab === "trial_balance" && trialBalance && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 p-5 bg-white border border-[#e9ebee] rounded-xl shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#edf4fc] text-[#5685b8] flex items-center justify-center font-bold">
                <Scale size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
                  General Ledger Trial Balance
                  {trialBalance.isBalanced ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]">
                      <CheckCircle2 size={12} />
                      Zero-Delta Balanced
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#fdf0ef] text-[#db6e6e] border border-[#f8d2d0]">
                      Unbalanced: Delta PKR {trialBalance.delta}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-[#596475]">Strictly aggregated from posted journal lines</p>
              </div>
            </div>

            <div className="flex items-center gap-6 text-right font-mono">
              <div>
                <div className="text-[10px] font-semibold text-[#596475] uppercase tracking-wider">Grand Total Debits</div>
                <div className="text-lg font-bold text-[#292c32]">
                  PKR {Number(trialBalance.grandTotalDebit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-[#596475] uppercase tracking-wider">Grand Total Credits</div>
                <div className="text-lg font-bold text-[#292c32]">
                  PKR {Number(trialBalance.grandTotalCredit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Account Title</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Debit Postings</th>
                  <th className="py-3 px-4 text-right">Credit Postings</th>
                  <th className="py-3 px-4 text-right">Net Debit</th>
                  <th className="py-3 px-4 text-right">Net Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f3]">
                {trialBalance.accounts.map((a) => (
                  <tr key={a.accountId} className="hover:bg-[#fafbfc] transition-colors">
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                        {a.accountCode}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-xs text-[#292c32]">
                      {a.accountName}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-[#596475]">
                      {a.accountType}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#596475]">
                      {Number(a.totalDebit) > 0 ? Number(a.totalDebit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#596475]">
                      {Number(a.totalCredit) > 0 ? Number(a.totalCredit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                      {Number(a.netDebit) > 0 ? Number(a.netDebit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                      {Number(a.netCredit) > 0 ? Number(a.netCredit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#f9fafb] font-bold font-mono text-xs border-t-2 border-[#d8dce2] text-[#292c32]">
                <tr>
                  <td colSpan={3} className="py-3 px-4 text-left uppercase text-xs font-semibold text-[#596475]">
                    Grand Total
                  </td>
                  <td className="py-3 px-4 text-right">
                    {Number(trialBalance.grandTotalDebit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {Number(trialBalance.grandTotalCredit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-right text-[#27936b]">
                    {Number(trialBalance.grandTotalDebit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-4 text-right text-[#27936b]">
                    {Number(trialBalance.grandTotalCredit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Profit & Loss Statement */}
      {activeTab === "profit_loss" && profitLoss && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="bg-white border border-[#e9ebee] rounded-2xl p-6 shadow-xs space-y-6">
            <div className="text-center pb-4 border-b border-[#e9ebee]">
              <h2 className="text-xl font-bold text-[#292c32]">Statement of Profit & Loss</h2>
              <p className="text-xs text-[#596475] mt-1">Accrual Revenue, Direct Costs (COGS) & Operating Expenses</p>
            </div>

            {/* Revenue */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#292c32] border-b border-[#e9ebee] pb-2 uppercase tracking-wide">
                <span>Operating Revenue (4xxx)</span>
                <span className="font-mono text-sm text-[#292c32]">
                  PKR {Number(profitLoss.revenue.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {profitLoss.revenue.items.length === 0 ? (
                  <div className="text-[#596475] italic py-1">No revenue recorded in this period.</div>
                ) : (
                  profitLoss.revenue.items.map((r, i) => (
                    <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                      <span>{r.account_code} - {r.account_name} ({r.department_code})</span>
                      <span className="font-mono font-semibold text-[#292c32]">{Number(r.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* COGS */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#292c32] border-b border-[#e9ebee] pb-2 uppercase tracking-wide">
                <span>Less: Cost of Goods Sold (5xxx)</span>
                <span className="font-mono text-sm text-[#db6e6e]">
                  PKR ({Number(profitLoss.cogs.total).toLocaleString(undefined, { minimumFractionDigits: 2 })})
                </span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {profitLoss.cogs.items.length === 0 ? (
                  <div className="text-[#596475] italic py-1">No COGS recognized.</div>
                ) : (
                  profitLoss.cogs.items.map((c, i) => (
                    <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                      <span>{c.account_code} - {c.account_name}</span>
                      <span className="font-mono font-semibold text-[#292c32]">{Number(c.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Gross Profit */}
            <div className="flex items-center justify-between p-3.5 bg-[#f4faf6] border border-[#d2ecde] rounded-xl font-bold text-sm text-[#27936b]">
              <span>GROSS PROFIT</span>
              <span className="font-mono text-base">
                PKR {Number(profitLoss.grossProfit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            {/* Operating Expenses */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#292c32] border-b border-[#e9ebee] pb-2 uppercase tracking-wide">
                <span>Less: Operating Expenses (6xxx)</span>
                <span className="font-mono text-sm text-[#db6e6e]">
                  PKR ({Number(profitLoss.expenses.total).toLocaleString(undefined, { minimumFractionDigits: 2 })})
                </span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {profitLoss.expenses.items.length === 0 ? (
                  <div className="text-[#596475] italic py-1">No operating expenses posted.</div>
                ) : (
                  profitLoss.expenses.items.map((e, i) => (
                    <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                      <span>{e.account_code} - {e.account_name}</span>
                      <span className="font-mono font-semibold text-[#292c32]">{Number(e.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Net Operating Profit */}
            <div className="flex items-center justify-between p-4 bg-[#27936b] text-white rounded-xl font-bold text-base shadow-xs">
              <span className="tracking-wide">NET OPERATING PROFIT</span>
              <span className="font-mono text-lg">
                PKR {Number(profitLoss.netProfit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Balance Sheet */}
      {activeTab === "balance_sheet" && balanceSheet && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="bg-white border border-[#e9ebee] rounded-2xl p-6 shadow-xs space-y-6">
            <div className="text-center pb-4 border-b border-[#e9ebee]">
              <h2 className="text-xl font-bold text-[#292c32]">As-Of Balance Sheet</h2>
              <p className="text-xs text-[#596475] mt-1">Financial Position as of {balanceSheet.asOfDate}</p>
            </div>

            {/* Assets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#27936b] border-b border-[#c6e7d6] pb-2 uppercase tracking-wide">
                <span>Assets (1xxx)</span>
                <span className="font-mono text-sm">PKR {Number(balanceSheet.assets.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {balanceSheet.assets.items.map((a, i) => (
                  <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                    <span>{a.account_code} - {a.account_name}</span>
                    <span className="font-mono font-semibold text-[#292c32]">{Number(a.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Liabilities */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#bb8b25] border-b border-[#f4dfb5] pb-2 uppercase tracking-wide">
                <span>Liabilities (2xxx)</span>
                <span className="font-mono text-sm">PKR {Number(balanceSheet.liabilities.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {balanceSheet.liabilities.items.map((l, i) => (
                  <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                    <span>{l.account_code} - {l.account_name}</span>
                    <span className="font-mono font-semibold text-[#292c32]">{Number(l.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Equity */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#5685b8] border-b border-[#cce0f5] pb-2 uppercase tracking-wide">
                <span>Equity & Accumulated Reserves (3xxx)</span>
                <span className="font-mono text-sm">
                  PKR {(Number(balanceSheet.equity.total) + Number(balanceSheet.equity.currentPeriodProfit)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="space-y-1 pl-4 text-xs">
                {balanceSheet.equity.items.map((e, i) => (
                  <div key={i} className="flex justify-between py-1.5 text-[#596475] hover:text-[#292c32] transition-colors">
                    <span>{e.account_code} - {e.account_name}</span>
                    <span className="font-mono font-semibold text-[#292c32]">{Number(e.balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
                <div className="flex justify-between py-2 font-semibold text-[#27936b] border-t border-[#edf0f3] mt-1">
                  <span>Current Period Retained Profit</span>
                  <span className="font-mono">
                    {Number(balanceSheet.equity.currentPeriodProfit).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            </div>

            {/* Summary Equality Invariant */}
            <div className="grid grid-cols-2 gap-4 p-4 bg-[#f8f9fa] border border-[#e2e5ea] rounded-xl font-bold text-sm">
              <div>
                <span className="text-[10px] text-[#596475] uppercase font-semibold tracking-wider block">Total Assets</span>
                <span className="font-mono text-base text-[#27936b]">
                  PKR {Number(balanceSheet.assets.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-[#596475] uppercase font-semibold tracking-wider block">Total Liabilities & Equity</span>
                <span className="font-mono text-base text-[#5685b8]">
                  PKR {Number(balanceSheet.totalLiabilitiesAndEquity).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Subsidiary Ledger Statement */}
      {activeTab === "subledger" && subledger && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 p-5 bg-white border border-[#e9ebee] rounded-xl shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#f3eff9] text-[#8b70be] flex items-center justify-center font-bold">
                <FileText size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#292c32]">
                  Subsidiary Ledger Running Statement
                </h3>
                <p className="text-xs text-[#596475]">
                  Control Account: {subledger.accountCode === "1050" ? "1050 - Customer Accounts Receivable" : "2010 - Vendor Accounts Payable"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setSubledgerAccount("1050")}
                aria-pressed={subledgerAccount === "1050"}
                className={`choice-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  subledgerAccount === "1050"
                    ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                    : "bg-white text-[#596475] hover:bg-[#f6f7f9] border border-[#e2e5ea]"
                }`}
              >
                Customer AR (1050)
              </button>
              <button
                onClick={() => setSubledgerAccount("2010")}
                aria-pressed={subledgerAccount === "2010"}
                className={`choice-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  subledgerAccount === "2010"
                    ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
                    : "bg-white text-[#596475] hover:bg-[#f6f7f9] border border-[#e2e5ea]"
                }`}
              >
                Vendor AP (2010)
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Voucher #</th>
                  <th className="py-3 px-4">Party</th>
                  <th className="py-3 px-4">Narration / Description</th>
                  <th className="py-3 px-4 text-right">Debit</th>
                  <th className="py-3 px-4 text-right">Credit</th>
                  <th className="py-3 px-4 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f3]">
                {subledger.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#596475] text-sm">
                      No transactions found for this subsidiary ledger.
                    </td>
                  </tr>
                ) : (
                  subledger.transactions.map((t, i) => (
                    <tr key={i} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4 text-xs text-[#596475] font-mono">
                        {t.entryDate}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-xs text-[#292c32] px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] inline-block">
                          {t.entryNumber}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-xs text-[#292c32]">
                        {t.partyName || <span className="text-[#596475] italic font-normal">None</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#596475]">
                        {t.narration}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#596475]">
                        {Number(t.debit) > 0 ? Number(t.debit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#596475]">
                        {Number(t.credit) > 0 ? Number(t.credit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                        PKR {Number(t.runningBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export default FinancialReportsPage
