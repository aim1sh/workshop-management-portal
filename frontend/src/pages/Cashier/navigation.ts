import {
  ArrowUpDown, BookOpen, CalendarClock, CircleUserRound, Clock, CreditCard, ReceiptText, ShoppingBag, Wallet,
} from "lucide-react"
import type { AuthUser } from "../../components/auth/AuthGuard"
import { hasPermission } from "../../hooks/usePermissions"

export function isCashierUser(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  const role = (user.role || "").toLowerCase()
  return ["cashier", "pos_cashier"].includes(role)
}

export function getCashierNavigation(user: AuthUser) {
  if (!isCashierUser(user)) return []
  if (user.isPlatformAdmin || !hasPermission(user, "cashier", "view")) return []

  const canCollect = hasPermission(user, "cashier", "create") && hasPermission(user, "payments", "create")
  const canReview = hasPermission(user, "cashier_review", "view")

  return [
    { view: "", label: "New Sale", icon: ShoppingBag, show: canCollect && hasPermission(user, "counter_sales", "create"), aliases: ["pos"] },
    { view: "invoices", label: "Pay Existing Invoice", icon: CreditCard, show: hasPermission(user, "invoices", "view"), aliases: ["invoice"] },
    { view: "pending", label: "Pending payments", icon: Clock, show: canCollect || canReview },
    { view: "receipts", label: "Receipts", icon: ReceiptText, show: hasPermission(user, "payments", "view"), aliases: ["receipt"] },
    { view: "session", label: "My Shift", icon: Wallet, show: true },
    { view: "requests", label: "Refunds and reversals", icon: ArrowUpDown,
      show: canReview || hasPermission(user, "cashier_corrections", "create") || hasPermission(user, "cashier_movements", "create") },
    { view: "closing", label: "Daily closing", icon: CalendarClock, show: true },
    { view: "journal", label: "Finance journal", icon: BookOpen, show: canReview },
    { view: "account", label: "My account", icon: CircleUserRound, show: true },
  ].filter((item) => item.show).map((item) => ({
    ...item, path: item.view ? `/cashier/${item.view}` : "/cashier",
  }))
}
