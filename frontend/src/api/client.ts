/** Client boundary for PitPerks API endpoints. */
export type ApiErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "VALIDATION" | "CONFLICT" | "UNAVAILABLE"
export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message)
  }
}
export interface RequestContext {
  workshopId: string
  locationId: string
}
export async function pitperksRequest<T>(
  path: string,
  context: RequestContext,
  validate: (payload: unknown) => T,
  options: {
    method?: "GET" | "POST" | "PATCH"
    body?: unknown
    idempotencyKey?: string
    csrfToken?: string
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const base = import.meta.env.VITE_PITPERKS_API_URL
  if (!base)
    throw new ApiError("UNAVAILABLE", "PitPerks API is not configured.")
  if (!context.workshopId || !context.locationId)
    throw new ApiError("VALIDATION", "A workshop and location are required.")
  if (options.method && options.method !== "GET" && !options.csrfToken)
    throw new ApiError("FORBIDDEN", "A server-issued CSRF token is required.")
  const response = await fetch(
    `${base.replace(/\/$/, "")}/workshops/${encodeURIComponent(context.workshopId)}/locations/${encodeURIComponent(context.locationId)}/${path.replace(/^\//, "")}`,
    {
      method: options.method || "GET",
      credentials: "include",
      signal: options.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.idempotencyKey
          ? { "Idempotency-Key": options.idempotencyKey }
          : {}),
        ...(options.csrfToken ? { "X-CSRF-Token": options.csrfToken } : {}),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    },
  )
  if (!response.ok) {
    const code: ApiErrorCode =
      response.status === 401
        ? "UNAUTHENTICATED"
        : response.status === 403
          ? "FORBIDDEN"
          : response.status === 409
            ? "CONFLICT"
            : response.status === 422
              ? "VALIDATION"
              : "UNAVAILABLE"
    throw new ApiError(
      code,
      "The operation was not confirmed. Your changes have not been saved.",
    )
  }
  return validate(await response.json())
}

export const BACKEND_API_URL =
  import.meta.env.VITE_BACKEND_API_URL || "http://localhost:5001/api"

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem("pitperks_access_token")
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem("pitperks_access_token", token)
    } else {
      localStorage.removeItem("pitperks_access_token")
    }
  } catch {
    // Ignore localStorage errors
  }
}

let activeDepartmentCode = "DEP-MEC"

export function setActiveDepartmentCode(code: string): void {
  activeDepartmentCode = code
  try {
    localStorage.setItem("pitperks_department_code", code)
  } catch {
    // Ignore
  }
}

export function getActiveDepartmentCode(): string {
  try {
    const saved = localStorage.getItem("pitperks_department_code")
    if (saved) return saved
  } catch {
    // Ignore
  }
  return activeDepartmentCode
}

let activeWorkshopId = "00000000-0000-0000-0000-000000000001"

export function setActiveWorkshopId(id?: string | null): void {
  if (id && id !== "undefined" && id !== "null") {
    activeWorkshopId = id
    try {
      localStorage.setItem("pitperks_workshop_id", id)
    } catch {
      // Ignore
    }
  } else {
    activeWorkshopId = ""
    try {
      localStorage.removeItem("pitperks_workshop_id")
    } catch {
      // Ignore
    }
  }
}

export function getActiveWorkshopId(): string {
  try {
    const saved = localStorage.getItem("pitperks_workshop_id")
    if (saved && saved !== "undefined" && saved !== "null") return saved
  } catch {
    // Ignore
  }
  return activeWorkshopId
}

export async function fetchBackendApi<T = unknown>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  // Strip redundant leading slashes and optional 'api/' prefix to prevent double /api/api/
  const cleanEndpoint = endpoint.replace(/^\/?(api\/)?/, "")
  const url = `${BACKEND_API_URL.replace(/\/$/, "")}/${cleanEndpoint}`
  const token = getStoredToken()
  const deptCode = getActiveDepartmentCode()
  const workshopId = getActiveWorkshopId()

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(deptCode ? { "x-department-code": deptCode } : {}),
    ...(workshopId ? { "x-workshop-id": workshopId } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  }

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers,
  })

  if (!res.ok) {
    let errorDetail = res.statusText
    try {
      const errJson = await res.json()
      if (errJson?.message || errJson?.error) errorDetail = errJson.message || errJson.error
    } catch {
      // Use statusText
    }
    const err = new Error(errorDetail) as Error & { status: number }
    err.status = res.status
    throw err
  }

  const data = await res.json()
  // Enhance response with compatibility properties for various call patterns (.ok, .data, .json(), .status)
  if (typeof data === "object" && data !== null) {
    try {
      Object.defineProperty(data, "ok", { value: res.ok, enumerable: false, writable: true })
      if (!("status" in data)) Object.defineProperty(data, "status", { value: res.status, enumerable: false, writable: true })
      Object.defineProperty(data, "data", { value: data, enumerable: false, writable: true })
      Object.defineProperty(data, "json", { value: async () => data, enumerable: false, writable: true })
    } catch {
      // Ignore if non-extensible
    }
  }
  return data as T
}
