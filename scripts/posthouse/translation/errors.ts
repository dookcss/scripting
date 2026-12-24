export type TranslationErrorCode =
  | "not_configured"
  | "invalid_input"
  | "unsupported_language"
  | "unavailable"
  | "invalid_response"
  | "network"
  | "unknown"

export class TranslationError extends Error {
  constructor(
    public readonly code: TranslationErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "TranslationError"
  }
}

function readMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  return ""
}

export function normalizeTranslationError(
  error: unknown,
  fallbackMessage: string,
): TranslationError {
  if (error instanceof TranslationError) return error

  const raw = readMessage(error)
  const normalized = raw.toLowerCase()

  if (
    normalized.includes("not installed") ||
    normalized.includes("unavailable") ||
    normalized.includes("unsupported")
  ) {
    return new TranslationError(
      "unavailable",
      "系统翻译暂不支持该语言，或语言包尚未下载完成",
    )
  }
  if (
    normalized.includes("timed out") ||
    normalized.includes("timeout") ||
    normalized.includes("network") ||
    normalized.includes("connection")
  ) {
    return new TranslationError("network", "无法连接翻译服务，请检查网络")
  }

  return new TranslationError("unknown", raw || fallbackMessage)
}
