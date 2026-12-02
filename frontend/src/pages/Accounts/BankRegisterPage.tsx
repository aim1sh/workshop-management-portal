import { useEffect, useState } from "react"
import {
  Landmark,
  RotateCw,
  CheckCircle2,
  Clock,
} from "lucide-react"
import { Button, PageHeading } from "../../components/ui"
import { fetchBackendApi } from "../../api/client"

interface BankAccount {
  id: string
  bank_name: string
  account_title: string
  account_number: string
  iban: string | null
  account_code: string
  account_name: string
  ledger_balance: string
}

interface BankTransaction {
  id: string
  bank_account_id: string
  transaction_date: string
  instrument_type: string
  instrument_reference: string | null
  source_type: string | null
  debit_amount: string
  credit_amount: string
  reconciled: boolean
  reconciled_at: string | null
  reconciled_by_name: string | null
}

export function BankRegisterPage({ notify }: { notify?: (msg: string) => void }) {
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [transactions, setTransactions] = useState<BankTransaction[]>([])
  const [selectedAccountId, setSelectedAccountId] = useState<string>("")
  const [loading, setLoading] = useState(false)

  const loadData = async () => {
    setLoading(true)
    try {
      const [bRes, tRes]: any = await Promise.all([
        fetchBackendApi("cashier/bank-accounts"),
        fetchBackendApi("cashier/bank-transactions"),
      ])

      const bAccounts = bRes?.bankAccounts || bRes?.data?.bankAccounts
      if (bAccounts) {
        setBankAccounts(bAccounts)
        if (bAccounts.length > 0 && !selectedAccountId) {
          setSelectedAccountId(bAccounts[0].id)
        }
      }

      const txList = tRes?.transactions || tRes?.data?.transactions
      if (txList) {
        setTransactions(txList)
      }
    } catch (err) {
      console.error("Failed to load bank data:", err)
      notify?.("Error refreshing bank registers.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleReconcile = async (txId: string) => {
    try {
      const res: any = await fetchBackendApi(`cashier/bank-transactions/${txId}/reconcile`, {
        method: "POST",
      })
      if (res.ok || res.success) {
        notify?.("Transaction verified and reconciled against bank statement.")
        loadData()
      } else {
        notify?.(res.message || res.data?.message || "Failed to reconcile transaction.")
      }
    } catch (err: any) {
      notify?.(err.message || "Error reconciling transaction.")
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Bank Accounts & Transaction Registers"
        description="Dealership operational current accounts, register movements, and statement reconciliation."
      >
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadData} disabled={loading} className="flex items-center gap-1.5 text-xs">
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>
      </PageHeading>

      {/* Bank Account Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bankAccounts.map((b) => (
          <div
            key={b.id}
            className="bg-white border border-[#e9ebee] rounded-2xl p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#edf4fc] text-[#5685b8] flex items-center justify-center font-bold">
                  <Landmark size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-[#292c32]">{b.bank_name}</h3>
                  <p className="text-xs text-[#596475] font-mono">A/C: {b.account_number}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]">
                GL Account: {b.account_code}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs border-t border-[#edf0f3] pt-3">
              <div>
                <span className="text-[10px] font-semibold text-[#596475] uppercase tracking-wider block">Account Title</span>
                <span className="font-semibold text-[#292c32] mt-0.5 block">{b.account_title}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-semibold text-[#596475] uppercase tracking-wider block">Current Ledger Balance</span>
                <span className="font-mono text-lg font-bold text-[#27936b] mt-0.5 block">
                  PKR {Number(b.ledger_balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Transaction Register Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#292c32] flex items-center gap-2">
            <CheckCircle2 size={18} className="text-[#5685b8]" />
            Bank Transaction Register & Reconciliation
          </h3>
          <span className="text-xs text-[#596475]">Live movements via receipts and vendor settlements</span>
        </div>

        <div className="bg-white border border-[#e9ebee] rounded-xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f9fafb] text-[10px] font-semibold text-[#596475] uppercase tracking-wider border-b border-[#edf0f3]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Instrument / Type</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4 text-right">Debit (Deposit)</th>
                <th className="py-3 px-4 text-right">Credit (Withdrawal)</th>
                <th className="py-3 px-4 text-center">Reconciled</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f3]">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#596475] text-sm">
                    No bank transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[#fafbfc] transition-colors">
                    <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                      {t.transaction_date}
                    </td>
                    <td className="py-3 px-4 font-semibold text-xs uppercase text-[#292c32]">
                      {t.instrument_type}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#596475]">
                      {t.instrument_reference || "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#27936b] font-bold text-xs">
                      {Number(t.debit_amount) > 0 ? Number(t.debit_amount).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#db6e6e] font-bold text-xs">
                      {Number(t.credit_amount) > 0 ? Number(t.credit_amount).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "—"}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                          t.reconciled
                            ? "bg-[#edf7f1] text-[#27936b] border border-[#c6e7d6]"
                            : "bg-[#fcf4e3] text-[#bb8b25] border border-[#f4dfb5]"
                        }`}
                      >
                        {t.reconciled ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                        {t.reconciled ? "Reconciled" : "Pending Statement"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!t.reconciled ? (
                        <button
                          onClick={() => handleReconcile(t.id)}
                          className="inline-flex items-center gap-1 text-xs bg-[#a8431d] hover:bg-[#8f3515] text-white font-semibold px-2.5 py-1 rounded-lg transition-colors shadow-xs"
                        >
                          Mark Reconciled
                        </button>
                      ) : (
                        <span className="text-xs text-[#596475] font-medium">Verified</span>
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
  )
}

export default BankRegisterPage
