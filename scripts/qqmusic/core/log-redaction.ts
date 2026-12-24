const REDACTED = "[已脱敏]"
const SECRET_KEY = /^(?:cookies?|set[-_]?cookie|authorization|proxy[-_]?authorization|headers?|body|payload|data|params?|response|query|keyword|uin|loginuin|musicid|openid|unionid|guid|sign|signature|password|passwd|seccgi)$/i
const SECRET_SUFFIX = /(?:token|key|secret|ticket|credential|openid|unionid|uin|qrsig|sig)$/i
const SECRET_TEXT = /(\b["']?(?:[\w-]*(?:token|key|secret|ticket|openid|unionid|uin|qrsig|sig)|cookie|set-cookie|authorization|uin|loginuin|musicid|openid|unionid|guid|sign|signature|password|passwd|seccgi)["']?\s*[:=]\s*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s,;&}]+)/gi

export function redactText(text: string): string {
  return text

    .replace(/((?:set-cookie|cookie|authorization|proxy-authorization)\s*[:=]\s*)[^\r\n]*/gi, "$1" + REDACTED)
    .replace(/https?:\/\/[^\s<>"']+/gi, raw => {
      try {
        const url = new URL(raw)
        return url.origin + url.pathname + (url.search || url.hash ? "?[已移除参数]" : "")
      } catch { return "[URL已隐藏]" }
    })
    .replace(SECRET_TEXT, "$1" + REDACTED)
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]+/gi, "Bearer " + REDACTED)
    .replace(/[\r\n\t]/g, ch => ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : "\\t")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
}

export function sanitizeLogValue(value: unknown, depth = 0, seen = new Set<object>()): unknown {
  if (typeof value === "string") {
    const text = redactText(value)
    return text.length > 2048 ? text.slice(0, 2048) + "…[已截断]" : text
  }
  if (value == null || typeof value === "boolean" || typeof value === "number") return value
  if (typeof value === "bigint") return String(value)
  if (typeof value !== "object") return "[不支持的值]"
  if (seen.has(value)) return "[循环引用]"
  if (depth >= 4) return "[深度限制]"
  seen.add(value)
  try {
    if (Array.isArray(value)) {
      const items = value.slice(0, 20).map(item => sanitizeLogValue(item, depth + 1, seen))
      if (value.length > 20) items.push("[更多项已省略]")
      return items
    }
    const result: Record<string, unknown> = Object.create(null)
    const keys = Object.keys(value)

    if (value instanceof Error || Object.prototype.toString.call(value) === "[object Error]") {
      keys.unshift("name", "message", "stack")
    }
    for (const key of [...new Set(keys)].slice(0, 32)) {
      const safeKey = redactText(key).slice(0, 80)
      if (SECRET_KEY.test(key) || SECRET_SUFFIX.test(key)) { result[safeKey] = REDACTED; continue }
      try { result[safeKey] = sanitizeLogValue((value as Record<string, unknown>)[key], depth + 1, seen) }
      catch { result[safeKey] = "[读取失败]" }
    }
    if (keys.length > 32) result["…"] = "[更多字段已省略]"
    return result
  } finally { seen.delete(value) }
}

export function formatLogValue(value: unknown): string {
  try {
    const safe = sanitizeLogValue(value)
    return typeof safe === "string" ? safe : JSON.stringify(safe) ?? "undefined"
  } catch { return "[日志参数处理失败]" }
}
