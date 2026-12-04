import { type AuthUser, type TenantCapabilities } from "../components/auth/AuthGuard"

export type PermissionAction = "view" | "create" | "edit" | "approve" | "export" | "reverse" | "delete"

/**
 * Checks whether a platform module is enabled for the active business tenant.
 * Returns true if capabilities are not yet loaded or moduleKey is omitted.
 */
export function isModuleEnabled(
  capabilities: TenantCapabilities | null | undefined,
  moduleKey?: string,
): boolean {
  if (!moduleKey) return true
  const modules = capabilities?.modules
  if (!modules || Object.keys(modules).length === 0) return true
  return modules[moduleKey] === true
}

/**
 * Checks whether a granular feature flag is enabled for the active business tenant.
 */
export function isFeatureEnabled(
  capabilities: TenantCapabilities | null | undefined,
  featureKey?: string,
): boolean {
  if (!featureKey) return true
  const features = capabilities?.features
  if (!features || Object.keys(features).length === 0) return true
  return features[featureKey] === true
}

/**
 * Evaluates whether a user has permission to perform an action on a resource.
 * Inspects:
 * 1. Platform Super Admin flags
 * 2. Tenant Director / Owner full privileges
 * 3. 7-Action RBAC matrix (`user.actions[resource][action]`)
 * 4. Fallback role policy
 */
export function hasPermission(
  user: AuthUser | null | undefined,
  resource: string,
  action: PermissionAction = "view",
): boolean {
  if (!user) return false

  const role = (user.role || "").toLowerCase()

  // Platform Super Admin
  if (user.isPlatformAdmin || role === "platform_super_admin") {
    if (resource.startsWith("platform") || resource === "audit") {
      return true
    }
    // Platform admin has oversight but doesn't perform local bay tasks
    return action === "view"
  }

  // Non-cashier roles cannot access cashier workspace features
  if (!["cashier", "pos_cashier"].includes(role)) {
    if (["cashier", "cashier_review", "cashier_corrections", "cashier_movements", "counter_sales"].includes(resource)) {
      return false
    }
  }

  // Tenant Directors and Owners have full operational & administrative authority
  if (role === "owner" || role === "director") {
    // Platform administration routes are strictly reserved for platform admins
    if (resource.startsWith("platform")) {
      return false
    }
    return true
  }

  // Non-platform users cannot access platform administration
  if (resource.startsWith("platform")) {
    return false
  }

  // Check 7-Action normalized permission matrix if present
  if (user.actions && typeof user.actions === "object" && Object.keys(user.actions).length > 0) {
    const resActions = user.actions[resource]
    if (resActions && typeof resActions[action] === "boolean") {
      return resActions[action]
    }
    // If resource is not defined in normalized permissions, access is strictly denied
    return false
  }

  // Legacy wildcard check
  if (user.permissions && Array.isArray(user.permissions)) {
    if (user.permissions.includes("*") || user.permissions.includes(resource)) {
      return true
    }
  }

  // Fallback Role Policies (if actions matrix is loading or absent)
  switch (role) {
    case "service_advisor":
      if (["work_orders", "bookings", "customers", "vehicles"].includes(resource)) {
        return ["view", "create", "edit"].includes(action)
      }
      if (resource === "invoices") {
        return ["view", "create"].includes(action)
      }
      if (["inventory", "services"].includes(resource)) {
        return action === "view"
      }
      if (resource === "approvals") {
        return ["view", "create"].includes(action)
      }
      return false

    case "technician":
      if (resource === "work_orders") {
        return ["view", "edit"].includes(action)
      }
      if (["bookings", "vehicles", "inventory"].includes(resource)) {
        return action === "view"
      }
      return false

    case "storekeeper":
      if (["inventory", "parts", "suppliers"].includes(resource)) {
        return ["view", "create", "edit", "export"].includes(action)
      }
      if (resource === "work_orders") {
        return action === "view"
      }
      return false

    case "cashier":
      if (resource === "payments" || resource === "cashier") {
        return ["view", "create", "export"].includes(action)
      }
      if (["invoices", "customers"].includes(resource)) {
        return action === "view"
      }
      return false

    case "accounts_manager":
      if (["accounts", "invoices", "payments", "expenses", "cashier"].includes(resource)) {
        return ["view", "create", "edit", "approve", "export", "reverse"].includes(action)
      }
      if (resource === "approvals") {
        return ["view", "approve"].includes(action)
      }
      if (["reports", "customers", "suppliers", "work_orders", "inventory"].includes(resource)) {
        return action === "view"
      }
      return false

    case "salesperson":
      if (["customers", "documents"].includes(resource)) {
        return ["view", "create", "edit"].includes(action)
      }
      if (["bookings", "vehicles"].includes(resource)) {
        return ["view", "create"].includes(action)
      }
      if (resource === "work_orders") {
        return action === "view"
      }
      return false

    default:
      return false
  }
}

/**
 * Determines the authorized home landing page for a given role.
 */
export function getAuthorizedLandingPage(user: AuthUser | null | undefined): string {
  if (!user) return "/login"

  const role = (user.role || "").toLowerCase()
  if (user.isPlatformAdmin || role === "platform_super_admin") {
    return "/platform"
  }

  switch (role) {
    case "director":
    case "owner":
      return "/"
    case "accounts_manager":
      return "/invoices"
    case "service_advisor":
      return "/bookings"
    case "technician":
      return "/work-orders"
    case "storekeeper":
      return "/parts"
    case "cashier":
    case "pos_cashier":
      return "/cashier"
    case "salesperson":
      return "/customers"
    default:
      return "/"
  }
}
