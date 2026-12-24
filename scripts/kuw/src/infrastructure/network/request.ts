import { fetch } from "scripting"

export const API_REQUEST_TIMEOUT_SECONDS = 15

export const MEDIA_REQUEST_TIMEOUT_SECONDS = 120

export type RequestOptions = {
  method?: string
  headers?: Record<string, string>
  body?: string | Uint8Array | null
  allowInsecureRequest?: boolean
  timeout?: number
  signal?: unknown
  debugLabel?: string
}

export function request(url: string, options: RequestOptions = {}) {
  const { timeout = API_REQUEST_TIMEOUT_SECONDS, ...init } = options
  return fetch(url, { ...init, timeout } as any)
}

export function isRequestAborted(error: unknown): boolean {
  if (!error) return false
  if (typeof error === "object" && "name" in error && (error as { name?: string }).name === "AbortError") {
    return true
  }
  return String(error).toLowerCase().includes("abort")
}
