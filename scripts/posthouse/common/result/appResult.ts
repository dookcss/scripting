export type AppErrorKind =
  | "validation"
  | "notConfigured"
  | "auth"
  | "network"
  | "timeout"
  | "server"
  | "notFound"
  | "permission"
  | "cancelled"
  | "unknown"

export type AppError = {
  kind: AppErrorKind
  message: string

  code?: string
}

export type AppOk<T> = { ok: true; data: T }
export type AppFail = { ok: false; error: AppError }
export type AppResult<T> = AppOk<T> | AppFail

const RETRYABLE_KINDS: ReadonlySet<AppErrorKind> = new Set<AppErrorKind>([
  "network",
  "timeout",
  "server",
])

const CONFIGURABLE_KINDS: ReadonlySet<AppErrorKind> = new Set<AppErrorKind>([
  "notConfigured",
  "auth",
])

export function ok<T>(data: T): AppOk<T> {
  return { ok: true, data }
}

export function fail(
  kind: AppErrorKind,
  message: string,
  code?: string,
): AppFail {
  return { ok: false, error: { kind, message, code } }
}

export function isRetryable(error: AppError): boolean {
  return RETRYABLE_KINDS.has(error.kind)
}

export function needsConfiguration(error: AppError): boolean {
  return CONFIGURABLE_KINDS.has(error.kind)
}

export function toAppError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof Error) {
    return { kind: "unknown", message: error.message || fallbackMessage }
  }
  if (typeof error === "string" && error.trim()) {
    return { kind: "unknown", message: error }
  }
  return { kind: "unknown", message: fallbackMessage }
}

export type AsyncStatus = "idle" | "loading" | "refreshing" | "ready" | "error"

export function isBusy(status: AsyncStatus): boolean {
  return status === "loading" || status === "refreshing"
}
