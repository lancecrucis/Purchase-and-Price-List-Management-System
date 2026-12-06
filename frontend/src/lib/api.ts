export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(
    message: string,
    status: number,
    code: string,
  ) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
  const response = await fetch(`${apiBaseUrl}/api${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })

  if (response.status === 204) return undefined as T

  const result = await response.json().catch(() => null) as {
    error?: { code?: string; message?: string }
  } | T | null

  if (!response.ok) {
    const error = result && typeof result === 'object' && 'error' in result ? result.error : undefined
    throw new ApiError(
      error?.message ?? 'Something went wrong.',
      response.status,
      error?.code ?? 'REQUEST_FAILED',
    )
  }

  return result as T
}

export function post<T>(path: string, value: unknown) {
  return api<T>(path, { method: 'POST', body: JSON.stringify(value) })
}

export function put<T>(path: string, value: unknown) {
  return api<T>(path, { method: 'PUT', body: JSON.stringify(value) })
}

export function remove(path: string) {
  return api<void>(path, { method: 'DELETE' })
}
