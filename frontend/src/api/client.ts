/** Proposed client boundary only. No live endpoint is configured or called by the demo. */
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

export async function fetchBackendApi<T = unknown>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${BACKEND_API_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  })
  if (!res.ok) {
    throw new Error(`Backend API error (${res.status}): ${res.statusText}`)
  }
  return res.json() as Promise<T>
}
