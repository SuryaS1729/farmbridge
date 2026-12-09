export type AdminSession = {
  user: {
    id: string
    phoneNumber?: string | null
    phoneNumberVerified?: boolean
    role?: string
  }
} | null

export class ApiError extends Error {
  readonly status: number
  readonly fields?: Record<string, string[] | undefined>

  constructor(message: string, status: number, fields?: Record<string, string[] | undefined>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
  }
}

let unauthorizedHandler: (() => void) | null = null

/** Registers a global callback invoked whenever an authenticated admin API call returns 401. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:8787'
).replace(/\/$/, '')

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null
  if (/^https?:\/\//i.test(url)) return url
  return `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`
}

export async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include',
    signal: options.signal,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const payload = (await response.json().catch(() => null)) as
    | { error?: string | { message?: string }; fields?: Record<string, string[] | undefined> }
    | T
    | null

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      unauthorizedHandler?.()
    }
    const errorValue =
      payload && typeof payload === 'object' && 'error' in payload
        ? payload.error
        : null
    const fields =
      payload && typeof payload === 'object' && 'fields' in payload
        ? (payload.fields as Record<string, string[] | undefined> | undefined)
        : undefined
    const message =
      typeof errorValue === 'string'
        ? errorValue
        : errorValue?.message ?? 'The request could not be completed.'
    throw new ApiError(message, response.status, fields)
  }

  return payload as T
}

export function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.'
}
