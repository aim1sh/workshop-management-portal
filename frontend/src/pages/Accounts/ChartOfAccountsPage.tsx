import { useEffect, useState, useMemo } from "react"
import {
  BookOpen,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Wallet,
  Scale,
  Landmark,
  BadgePercent,
  ShoppingCart,
  Receipt,
  RotateCw,
  Plus,
  Lock,
  Calendar,
  AlertCircle,
  X,
} from "lucide-react"
import { Button, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

export interface AccountItem {
  id: string
  dealership_id: string
  account_code: string
  account_name: string
  account_type: "asset" | "liability" | "equity" | "revenue" | "cogs" | "expense"
  department_code: string | null
  is_active: boolean
  created_at: string
}

interface JournalEntryItem {
  id: string
  entry_number: string
  entry_date: string
  department_code: string
  reference_type: string
  narration: string
  created_by_name: string | null
  total_amount: string
  posted_at: string
  status: string
  lines: Array<{
    id: string
    account_code: string
    account_name: string
    account_type: string
    debit_amount: string
    credit_amount: string
    description: string | null
  }>
}

interface AccountingPeriod {
  id: string
  period_name: string
  start_date: string
  end_date: string
  is_closed: boolean
  closed_by_name: string | null
  closed_at: string | null
}

interface TaxRule {
  id: string
  department_code: string
  tax_name: string
  tax_rate_percent: string
  is_active: boolean
}

interface CategoryMeta {
  key: string
  label: string
  range: string
  icon: typeof Wallet
  colorClass: string
  badgeClass: string
  headerBg: string
  description: string
}

const CATEGORIES: CategoryMeta[] = [
  {
    key: "asset",
    label: "Assets",
    range: "1xxx",
    icon: Wallet,
    colorClass: "text-[#27936b]",
    badgeClass: "bg-[#edf7f1] text-[#27936b] border-[#c6e7d6]",
    headerBg: "bg-[#f4faf6] border-[#d2ecde]",
    description: "Liquid cash, bank registers, customer receivables, and inventory assets.",
  },
  {
    key: "liability",
    label: "Liabilities",
    range: "2xxx",
    icon: Landmark,
    colorClass: "text-[#bb8b25]",
    badgeClass: "bg-[#fcf4e3] text-[#bb8b25] border-[#f4dfb5]",
    headerBg: "bg-[#fdfaf3] border-[#f5e7c8]",
    description: "Vendor payables, customer advance deposits, and sales tax obligations.",
  },
  {
    key: "equity",
    label: "Equity",
    range: "3xxx",
    icon: Scale,
    colorClass: "text-[#8b70be]",
    badgeClass: "bg-[#f3eff9] text-[#8b70be] border-[#ded3f2]",
    headerBg: "bg-[#f8f5fc] border-[#e6def6]",
    description: "Owner capital, partner equity shares, and historical retained earnings.",
  },
  {
    key: "revenue",
    label: "Revenue",
    range: "4xxx",
    icon: Receipt,
    colorClass: "text-[#5685b8]",
    badgeClass: "bg-[#edf4fc] text-[#5685b8] border-[#cce0f5]",
    headerBg: "bg-[#f3f7fd] border-[#d7e6f8]",
    description: "Revenues from vehicle sales, service repairs, paint, and counter spare parts.",
  },
  {
    key: "cogs",
    label: "Cost of Goods Sold (COGS)",
    range: "5xxx",
    icon: ShoppingCart,
    colorClass: "text-[#ee703d]",
    badgeClass: "bg-[#fff0e5] text-[#ee703d] border-[#fcd5c0]",
    headerBg: "bg-[#fff7f2] border-[#fce2d4]",
    description: "Direct costs of sold vehicles, issued parts, and shift discrepancy adjustments.",
  },
  {
    key: "expense",
    label: "Operating Expenses",
    range: "6xxx",
    icon: BadgePercent,
    colorClass: "text-[#db6e6e]",
    badgeClass: "bg-[#fdf0f0] text-[#db6e6e] border-[#f8cfcf]",
    headerBg: "bg-[#fef6f6] border-[#f9dfdf]",
    description: "Workshop utility tariffs, consumed supplies, marketing, and dealership overhead.",
  },
]

export function ChartOfAccountsPage({ notify }: { notify?: (msg: string) => void }) {
  const [topTab, setTopTab] = useState<"accounts" | "journals" | "periods" | "tax">("accounts")
  const [accounts, setAccounts] = useState<AccountItem[]>([])
  const [journals, setJournals] = useState<JournalEntryItem[]>([])
  const [periods, setPeriods] = useState<AccountingPeriod[]>([])
  const [taxRules, setTaxRules] = useState<TaxRule[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")

  // Modal States
  const [showJournalModal, setShowJournalModal] = useState(false)
  const [showPeriodModal, setShowPeriodModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Journal form state
  const [narration, setNarration] = useState("")
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split("T")[0])
  const [allowOverride, setAllowOverride] = useState(false)
  const [overrideReason, setOverrideReason] = useState("")
  const [lines, setLines] = useState<Array<{ accountId: string; debitAmount: string; creditAmount: string; description: string }>>([
    { accountId: "", debitAmount: "", creditAmount: "0.00", description: "" },
    { accountId: "", debitAmount: "0.00", creditAmount: "", description: "" },
  ])

  // New period state
  const [newPeriodName, setNewPeriodName] = useState("")
  const [newPeriodStart, setNewPeriodStart] = useState("")
  const [newPeriodEnd, setNewPeriodEnd] = useState("")

  const loadAll = async () => {
    setLoading(true)
    try {
      const [coaRes, jvRes, perRes, taxRes] = await Promise.all([
        fetchBackendApi<any>("accounts/chart-of-accounts?includeInactive=true"),
        fetchBackendApi<any>("accounts/journal-entries?limit=50"),
        fetchBackendApi<any>("accounts/periods"),
        fetchBackendApi<any>("accounts/tax-rules"),
      ])

      const accList = coaRes?.accounts || coaRes?.data?.accounts
      if (accList) setAccounts(accList)

      const jvList = jvRes?.entries || jvRes?.data?.entries
      if (jvList) setJournals(jvList)

      const perList = perRes?.periods || perRes?.data?.periods
      if (perList) setPeriods(perList)

      const taxList = taxRes?.taxRules || taxRes?.data?.taxRules
      if (taxList) setTaxRules(taxList)
    } catch (err: any) {
      console.error("Failed to load accounts data:", err)
      notify?.(err.message || "Failed to load accounting data.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Live Zero-Delta Balancing Validation
  const journalBalance = useMemo(() => {
    let totalDebit = 0
    let totalCredit = 0
    for (const l of lines) {
      totalDebit += parseFloat(l.debitAmount) || 0
      totalCredit += parseFloat(l.creditAmount) || 0
    }
    const delta = Math.round((totalDebit - totalCredit) * 100) / 100
    const isBalanced = delta === 0 && totalDebit > 0
    return { totalDebit, totalCredit, delta, isBalanced }
  }, [lines])

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!journalBalance.isBalanced) {
      notify?.("Journal entry is unbalanced. Debits must equal credits.")
      return
    }

    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("accounts/journal-entries", {
        method: "POST",
        body: JSON.stringify({
          narration,
          entryDate,
          lines: lines.map((l) => ({
            accountId: l.accountId,
            debitAmount: l.debitAmount || "0.00",
            creditAmount: l.creditAmount || "0.00",
            description: l.description,
          })),
          allowClosedPeriodOverride: allowOverride,
          overrideReason: allowOverride ? overrideReason : null,
        }),
      })

      if (res.ok || res.success) {
        const vNum = res.entry?.entry_number || res.data?.entry?.entry_number || "Entry"
        notify?.(`Voucher ${vNum} posted and permanently sealed!`)
        setShowJournalModal(false)
        setNarration("")
        setLines([
          { accountId: "", debitAmount: "", creditAmount: "0.00", description: "" },
          { accountId: "", debitAmount: "0.00", creditAmount: "", description: "" },
        ])
        loadAll()
      } else {
        notify?.(res.message || res.data?.message || "Failed to post journal entry.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error posting journal.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const res: any = await fetchBackendApi("accounts/periods", {
        method: "POST",
        body: JSON.stringify({
          periodName: newPeriodName,
          startDate: newPeriodStart,
          endDate: newPeriodEnd,
        }),
      })
      if (res.ok || res.success) {
        notify?.("Accounting period registered.")
        setShowPeriodModal(false)
        setNewPeriodName("")
        loadAll()
      } else {
        notify?.(res.message || res.data?.message || "Failed to create period.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error creating period.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleClosePeriod = async (periodId: string) => {
    if (!window.confirm("Close this accounting period? Further regular postings into this date range will be blocked.")) {
      return
    }
    try {
      const res: any = await fetchBackendApi(`accounts/periods/${periodId}/close`, { method: "POST" })
      if (res.ok || res.success) {
        notify?.("Accounting period closed successfully.")
        loadAll()
      } else {
        notify?.(res.message || res.data?.message || "Failed to close period.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error closing period.")
    }
  }

  const handleToggleTaxRule = async (rule: TaxRule) => {
    try {
      const res: any = await fetchBackendApi(`accounts/tax-rules/${rule.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !rule.is_active }),
      })
      if (res.ok || res.success) {
        notify?.(`Tax rule '${rule.tax_name}' ${!rule.is_active ? "activated" : "deactivated"}.`)
        loadAll()
      } else {
        notify?.(res.message || res.data?.message || "Failed to update tax rule.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error updating tax rule.")
    }
  }

  // Filter accounts
  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (categoryFilter !== "all" && acc.account_type.toLowerCase() !== categoryFilter.toLowerCase()) {
        return false
      }
      if (statusFilter === "active" && !acc.is_active) return false
      if (statusFilter === "inactive" && acc.is_active) return false

      if (search.trim()) {
        const q = search.trim().toLowerCase()
        const codeMatch = acc.account_code.toLowerCase().includes(q)
        const nameMatch = acc.account_name.toLowerCase().includes(q)
        const deptMatch = (acc.department_code || "").toLowerCase().includes(q)
        if (!codeMatch && !nameMatch && !deptMatch) return false
      }
      return true
    })
  }, [accounts, categoryFilter, statusFilter, search])

  // Group accounts
  const groupedAccounts = useMemo(() => {
    const map = new Map<string, AccountItem[]>()
    for (const cat of CATEGORIES) map.set(cat.key, [])
    for (const acc of filteredAccounts) {
      const typeKey = acc.account_type.toLowerCase()
      if (!map.has(typeKey)) map.set(typeKey, [])
      map.get(typeKey)!.push(acc)
    }
    return map
  }, [filteredAccounts])

  const stats = useMemo(() => {
    const total = accounts.length
    const active = accounts.filter((a) => a.is_active).length
    return { total, active }
  }, [accounts])

  return (
    <div className="space-y-6">
      <PageHeading
        title="Accounts & General Ledger Management"
        description="Double-entry Chart of Accounts, immutable journal vouchers, closed periods, and configurable taxation."
      >
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadAll} disabled={loading} className="flex items-center gap-1.5 text-xs">
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </Button>
          <button
            onClick={() => setShowJournalModal(true)}
            className="btn btn-primary inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
          >
            <Plus size={14} />
            Post Journal Voucher
          </button>
        </div>
      </PageHeading>

      {/* Primary Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-[#e9ebee] pb-3 overflow-x-auto">
        <button
          onClick={() => setTopTab("accounts")}
          aria-pressed={topTab === "accounts"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            topTab === "accounts"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <BookOpen size={14} className={topTab === "accounts" ? "text-[#8d3214]" : "text-[#596475]"} />
          <span>Chart of Accounts</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              topTab === "accounts" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {stats.total}
          </span>
        </button>

        <button
          onClick={() => setTopTab("journals")}
          aria-pressed={topTab === "journals"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            topTab === "journals"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <Receipt size={14} className={topTab === "journals" ? "text-[#8d3214]" : "text-[#596475]"} />
          <span>General Ledger Vouchers</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              topTab === "journals" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {journals.length}
          </span>
        </button>

        <button
          onClick={() => setTopTab("periods")}
          aria-pressed={topTab === "periods"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            topTab === "periods"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <Calendar size={14} className={topTab === "periods" ? "text-[#8d3214]" : "text-[#596475]"} />
          <span>Accounting Periods</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              topTab === "periods" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {periods.length}
          </span>
        </button>

        <button
          onClick={() => setTopTab("tax")}
          aria-pressed={topTab === "tax"}
          className={`choice-button inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all ${
            topTab === "tax"
              ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5] shadow-xs"
              : "bg-white text-[#596475] hover:bg-[#f6f7f9] hover:text-[#292c32] border border-[#e2e5ea]"
          }`}
        >
          <BadgePercent size={14} className={topTab === "tax" ? "text-[#8d3214]" : "text-[#596475]"} />
          <span>Tax Rules & Rates</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              topTab === "tax" ? "bg-[#f9d9c6] text-[#df6838] font-bold" : "bg-[#f0f2f5] text-[#596475]"
            }`}
          >
            {taxRules.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Chart of Accounts Directory */}
      {topTab === "accounts" && (
        <div className="space-y-6">
          {/* Search and Filters Bar */}
          <div className="bg-white border border-[#e9ebee] rounded-xl p-4 shadow-xs space-y-3.5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* Search Box with Non-Overlapping Icon */}
              <div className="relative flex-1 max-w-md">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9ca3af] pointer-events-none z-10" />
                <input
                  type="text"
                  placeholder="Search by code (e.g. 1011) or account title..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full !pl-10 !pr-4 py-2 text-xs rounded-lg border border-[#e3e6eb] bg-white text-[#292c32] placeholder-[#616b7b] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20 transition-all"
                />
              </div>

              {/* Status Filter Buttons */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#596475]">Status:</span>
                {(["all", "active", "inactive"] as const).map((s) => {
                  const isSelected = statusFilter === s
                  return (
                    <button
                      key={s}
                      onClick={() => setStatusFilter(s)}
                      aria-pressed={statusFilter === s}
                      className={`choice-button px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all ${
                        isSelected
                          ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5]"
                          : "bg-[#f5f6f8] text-[#596475] hover:bg-[#ebeef2] border border-[#e2e5ea]"
                      }`}
                    >
                      {s}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap pt-2.5 border-t border-[#f0f2f5]">
              <button
                onClick={() => setCategoryFilter("all")}
                aria-pressed={categoryFilter === "all"}
                className={`choice-button px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  categoryFilter === "all"
                    ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5]"
                    : "bg-[#f5f6f8] text-[#596475] hover:bg-[#ebeef2] border border-[#e2e5ea]"
                }`}
              >
                <span>All Categories</span>
                <span className={`ml-1.5 ${categoryFilter === "all" ? "text-[#df6838] font-bold" : "text-[#596475]"}`}>
                  ({stats.total})
                </span>
              </button>

              {CATEGORIES.map((cat) => {
                const count = accounts.filter((a) => a.account_type === cat.key).length
                const isSelected = categoryFilter === cat.key
                return (
                  <button
                    key={cat.key}
                    onClick={() => setCategoryFilter(cat.key)}
                    aria-pressed={categoryFilter === cat.key}
                    className={`choice-button px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      isSelected
                        ? "bg-[#fff0e7] text-[#8d3214] border border-[#fbd8c5]"
                        : "bg-[#f5f6f8] text-[#596475] hover:bg-[#ebeef2] border border-[#e2e5ea]"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span className={isSelected ? "text-[#df6838] font-bold" : "text-[#596475]"}>
                      ({count})
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Grouped Account Tables */}
          <div className="space-y-5">
            {CATEGORIES.map((cat) => {
              const catAccounts = groupedAccounts.get(cat.key) || []
              if (categoryFilter !== "all" && categoryFilter !== cat.key) return null
              if (catAccounts.length === 0) return null

              return (
                <div key={cat.key} className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
                  {/* Category Header */}
                  <div className={`px-4 py-3 border-b ${cat.headerBg} flex items-center justify-between`}>
                    <div className="flex items-center gap-2.5">
                      <cat.icon size={17} className={cat.colorClass} />
                      <h3 className="font-bold text-sm text-[#292c32]">{cat.label} ({cat.range})</h3>
                      <span className="text-xs text-[#596475] hidden sm:inline">• {cat.description}</span>
                    </div>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-white border border-[#e2e5ea] text-[#515b69]">
                      {catAccounts.length} {catAccounts.length === 1 ? "account" : "accounts"}
                    </span>
                  </div>

                  {/* Account Table */}
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                      <tr>
                        <th className="py-2.5 px-4 w-36">Account Code</th>
                        <th className="py-2.5 px-4">Account Title</th>
                        <th className="py-2.5 px-4 w-44">Department Scope</th>
                        <th className="py-2.5 px-4 w-32 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f2f5]">
                      {catAccounts.map((acc) => (
                        <tr key={acc.id} className="hover:bg-[#fafbfc] transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-xs text-[#292c32]">
                            <span className="px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea] text-[#292c32]">
                              {acc.account_code}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#292c32]">
                            {acc.account_name}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#596475]">
                            <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#edf0f3]">
                              {acc.department_code || "DEP-ACC"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            {acc.is_active ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]">
                                <CheckCircle2 size={13} /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#fdf0ef] text-[#db6e6e] border border-[#f8d2d0]">
                                <XCircle size={13} /> Inactive
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            })}

            {/* Empty State */}
            {filteredAccounts.length === 0 && (
              <div className="bg-white border border-[#e9ebee] rounded-xl p-12 text-center space-y-3">
                <Search size={32} className="mx-auto text-[#a0a5ad]" />
                <h3 className="font-bold text-sm text-[#292c32]">No Accounts Match Your Filter</h3>
                <p className="text-xs text-[#596475] max-w-md mx-auto">
                  No account codes or titles matched &ldquo;{search}&rdquo;. Try clearing your search query or adjusting your category/status filters.
                </p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch("")
                    setCategoryFilter("all")
                    setStatusFilter("all")
                  }}
                  className="text-xs"
                >
                  Reset Filters
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: General Ledger Vouchers */}
      {topTab === "journals" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-[#edf0f3] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#292c32]">General Ledger Journal Vouchers</h3>
                <p className="text-xs text-[#596475] mt-0.5">Immutable financial ledger records sealed with balanced debits and credits.</p>
              </div>
              <button
                onClick={() => setShowJournalModal(true)}
                className="btn btn-primary inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
              >
                <Plus size={14} />
                Post Journal Voucher
              </button>
            </div>

            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4 w-36">Voucher Number</th>
                  <th className="py-3 px-4 w-28">Date</th>
                  <th className="py-3 px-4">Narration & Line Accounts</th>
                  <th className="py-3 px-4 w-36">Reference</th>
                  <th className="py-3 px-4 text-right w-40">Amount (PKR)</th>
                  <th className="py-3 px-4 text-center w-28">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f2f5]">
                {journals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#596475] text-xs">
                      No journal vouchers posted yet. Click &ldquo;Post Journal Voucher&rdquo; to create your first manual voucher.
                    </td>
                  </tr>
                ) : (
                  journals.map((jv) => (
                    <tr key={jv.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-xs text-[#292c32]">
                        <span className="px-2 py-0.5 rounded bg-[#f0f2f5] border border-[#e2e5ea]">
                          {jv.entry_number}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#596475]">
                        {jv.entry_date}
                      </td>
                      <td className="py-3 px-4 text-[#292c32]">
                        <div className="font-semibold text-xs text-[#292c32]">{jv.narration}</div>
                        <div className="text-[11px] text-[#596475] mt-1 font-mono">
                          {jv.lines?.map((l) => `${l.account_code} (${Number(l.debit_amount) > 0 ? "Dr" : "Cr"})`).join(" • ")}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px] font-mono text-[#596475] uppercase">
                        <span className="px-1.5 py-0.5 rounded bg-[#f8fafc] border border-[#edf0f3]">
                          {jv.reference_type}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#292c32]">
                        PKR {Number(jv.total_amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6] uppercase">
                          <CheckCircle2 size={12} /> {jv.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Accounting Periods */}
      {topTab === "periods" && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-[#edf0f3] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#292c32]">Closed & Active Accounting Periods</h3>
                <p className="text-xs text-[#596475] mt-0.5">Control posting windows and audited Director closed-period overrides.</p>
              </div>
              <button
                onClick={() => setShowPeriodModal(true)}
                className="btn btn-primary inline-flex items-center gap-1.5 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-3 py-2 rounded-lg transition-colors shadow-xs"
              >
                <Plus size={14} />
                New Accounting Period
              </button>
            </div>

            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Period Name</th>
                  <th className="py-3 px-4 w-36">Start Date</th>
                  <th className="py-3 px-4 w-36">End Date</th>
                  <th className="py-3 px-4 w-44 text-center">Lock Status</th>
                  <th className="py-3 px-4 text-right w-36">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f2f5]">
                {periods.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[#596475] text-xs">
                      No accounting periods defined yet. Click &ldquo;New Accounting Period&rdquo; to establish your fiscal calendar.
                    </td>
                  </tr>
                ) : (
                  periods.map((p) => (
                    <tr key={p.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-xs text-[#292c32]">{p.period_name}</td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#596475]">{p.start_date}</td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#596475]">{p.end_date}</td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                            p.is_closed ? "bg-[#fdf0ef] text-[#db6e6e] border border-[#f8d2d0]" : "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                          }`}
                        >
                          {p.is_closed ? <Lock size={12} /> : <CheckCircle2 size={12} />}
                          {p.is_closed ? "Closed & Locked" : "Open for Postings"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {!p.is_closed ? (
                          <button
                            onClick={() => handleClosePeriod(p.id)}
                            className="px-2.5 py-1 text-xs text-[#db6e6e] hover:bg-[#fdf0ef] rounded border border-[#f8d2d0] font-semibold transition-colors"
                          >
                            Close Period
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#596475] italic">Permanent</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Tax Rules */}
      {topTab === "tax" && (
        <div className="space-y-4">
          <div className="bg-[#fff7eb] border border-[#f4e6cf] p-4 rounded-xl text-xs text-[#8c6b2d] flex items-start gap-2.5">
            <AlertCircle size={18} className="text-[#c4a04e] shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold text-[#8c6b2d]">Approved Dealership Taxation Policy:</strong> Statutory tax rules are dynamically configured here. Per owner baseline approval, statutory templates start with 0.00% and remain inactive until activated by dealership finance administration.
            </div>
          </div>

          <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-[#edf0f3]">
              <h3 className="font-bold text-sm text-[#292c32]">Tax Rules & Rates Configuration</h3>
              <p className="text-xs text-[#596475] mt-0.5">Define statutory provincial and sales tax rates applied to work order invoices and counter sales.</p>
            </div>

            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
                <tr>
                  <th className="py-3 px-4">Tax Authority / Rule Title</th>
                  <th className="py-3 px-4 w-40">Department Scope</th>
                  <th className="py-3 px-4 text-right w-36">Active Rate (%)</th>
                  <th className="py-3 px-4 text-center w-36">Status</th>
                  <th className="py-3 px-4 text-right w-36">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f2f5]">
                {taxRules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-[#596475] text-xs">
                      No tax rules configured.
                    </td>
                  </tr>
                ) : (
                  taxRules.map((t) => (
                    <tr key={t.id} className="hover:bg-[#fafbfc] transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-xs text-[#292c32]">{t.tax_name}</td>
                      <td className="py-3.5 px-4 text-xs font-mono text-[#596475]">
                        <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#edf0f3]">
                          {t.department_code}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-xs text-[#292c32]">{t.tax_rate_percent}%</td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                            t.is_active ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]" : "bg-[#f0f2f5] text-[#596475] border border-[#e2e5ea]"
                          }`}
                        >
                          {t.is_active ? <CheckCircle2 size={12} /> : null}
                          {t.is_active ? "Active" : "Inactive (0%)"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleToggleTaxRule(t)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            t.is_active
                              ? "bg-[#f5f6f8] text-[#596475] hover:bg-[#ebeef2] border border-[#e2e5ea]"
                              : "bg-[#a8431d] hover:bg-[#8f3515] text-white"
                          }`}
                        >
                          {t.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Post Manual Journal Voucher */}
      {showJournalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#edf0f3]">
              <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
                <BookOpen size={18} className="text-[#ee703d]" />
                Post General Ledger Journal Voucher
              </h3>
              <button
                onClick={() => setShowJournalModal(false)}
                className="text-[#596475] hover:text-[#292c32] p-1 rounded-lg hover:bg-[#f5f6f8]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePostJournal} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#515b69] mb-1">Voucher Narration *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bank loan interest adjustment"
                    value={narration}
                    onChange={(e) => setNarration(e.target.value)}
                    className="w-full px-3 py-2 border border-[#e3e6eb] rounded-lg text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#515b69] mb-1">Entry Date</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#e3e6eb] rounded-lg text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20"
                  />
                </div>
              </div>

              {/* Journal Lines */}
              <div className="space-y-2 border-t border-[#f0f2f5] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-[#596475] tracking-wider">Journal Lines (Zero-Delta Required)</span>
                  <button
                    type="button"
                    onClick={() => setLines([...lines, { accountId: "", debitAmount: "", creditAmount: "", description: "" }])}
                    className="text-xs text-[#ee703d] hover:text-[#df622e] font-semibold flex items-center gap-1"
                  >
                    <Plus size={13} /> Add Line
                  </button>
                </div>

                <div className="space-y-2">
                  {lines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-[#f8fafc] border border-[#eef1f5] p-2.5 rounded-lg text-xs">
                      <div className="col-span-5">
                        <select
                          required
                          value={line.accountId}
                          onChange={(e) => {
                            const updated = [...lines]
                            updated[idx].accountId = e.target.value
                            setLines(updated)
                          }}
                          className="w-full px-2 py-1.5 border border-[#e3e6eb] rounded bg-white text-[#292c32] text-xs focus:border-[#ee703d] focus:outline-none"
                        >
                          <option value="">Select Account...</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.account_code} - {a.account_name} ({a.account_type})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Debit (PKR)"
                          value={line.debitAmount}
                          onChange={(e) => {
                            const updated = [...lines]
                            updated[idx].debitAmount = e.target.value
                            if (e.target.value && parseFloat(e.target.value) > 0) {
                              updated[idx].creditAmount = "0.00"
                            }
                            setLines(updated)
                          }}
                          className="w-full px-2 py-1.5 border border-[#e3e6eb] rounded font-mono text-right bg-white text-[#292c32] text-xs focus:border-[#ee703d] focus:outline-none"
                        />
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Credit (PKR)"
                          value={line.creditAmount}
                          onChange={(e) => {
                            const updated = [...lines]
                            updated[idx].creditAmount = e.target.value
                            if (e.target.value && parseFloat(e.target.value) > 0) {
                              updated[idx].debitAmount = "0.00"
                            }
                            setLines(updated)
                          }}
                          className="w-full px-2 py-1.5 border border-[#e3e6eb] rounded font-mono text-right bg-white text-[#292c32] text-xs focus:border-[#ee703d] focus:outline-none"
                        />
                      </div>

                      <div className="col-span-1 text-center">
                        {lines.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            className="text-[#db6e6e] hover:text-[#b94a4a] p-1 font-bold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Zero-Delta Balancing Indicator */}
              <div
                className={`grid grid-cols-3 gap-3 p-3.5 rounded-xl text-xs font-mono border ${
                  journalBalance.isBalanced ? "bg-[#edf7f1] border-[#c6e7d6]" : "bg-[#fdf0ef] border-[#f8d2d0]"
                }`}
              >
                <div>
                  <span className="text-[#596475] block text-[10px] uppercase font-semibold">Total Debits</span>
                  <span className="text-xs font-bold text-[#292c32]">PKR {journalBalance.totalDebit.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[#596475] block text-[10px] uppercase font-semibold">Total Credits</span>
                  <span className="text-xs font-bold text-[#292c32]">PKR {journalBalance.totalCredit.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[#596475] block text-[10px] uppercase font-semibold">Net Variance (Delta)</span>
                  <span
                    className={`text-xs font-bold flex items-center gap-1 ${
                      journalBalance.isBalanced ? "text-[#27936b]" : "text-[#db6e6e]"
                    }`}
                  >
                    {journalBalance.isBalanced ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                    PKR {journalBalance.delta.toFixed(2)} {journalBalance.isBalanced ? "Balanced" : "Unbalanced"}
                  </span>
                </div>
              </div>

              {/* Director Override (if closed period) */}
              <div className="p-3 bg-[#f8fafc] border border-[#eef1f5] rounded-lg space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-[#515b69]">
                  <input
                    type="checkbox"
                    checked={allowOverride}
                    onChange={(e) => setAllowOverride(e.target.checked)}
                    className="accent-[#ee703d]"
                  />
                  <span>Audited Director Closed-Period Override</span>
                </label>
                {allowOverride && (
                  <input
                    type="text"
                    required
                    placeholder="Mandatory Director justification (minimum 15 characters)..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#e3e6eb] rounded text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f0f2f5]">
                <Button variant="secondary" onClick={() => setShowJournalModal(false)} type="button">
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !journalBalance.isBalanced}
                  className="bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold disabled:opacity-50"
                >
                  {submitting ? "Posting..." : "Post & Seal Voucher"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Accounting Period */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#e2e6eb] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#edf0f3]">
              <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
                <Calendar size={18} className="text-[#ee703d]" />
                New Accounting Period
              </h3>
              <button
                onClick={() => setShowPeriodModal(false)}
                className="text-[#596475] hover:text-[#292c32] p-1 rounded-lg hover:bg-[#f5f6f8]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreatePeriod} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#515b69] mb-1">Period Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FY 2026 - Q4 (October - December)"
                  value={newPeriodName}
                  onChange={(e) => setNewPeriodName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#e3e6eb] rounded-lg text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#515b69] mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={newPeriodStart}
                    onChange={(e) => setNewPeriodStart(e.target.value)}
                    className="w-full px-3 py-2 border border-[#e3e6eb] rounded-lg text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#515b69] mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={newPeriodEnd}
                    onChange={(e) => setNewPeriodEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-[#e3e6eb] rounded-lg text-xs bg-white text-[#292c32] focus:border-[#ee703d] focus:outline-none focus:ring-2 focus:ring-[#ee703d]/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f0f2f5]">
                <Button variant="secondary" onClick={() => setShowPeriodModal(false)} type="button">
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting} className="bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold">
                  {submitting ? "Creating..." : "Create Period"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default ChartOfAccountsPage
