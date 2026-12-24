import { fetch, type Response, type RequestInit } from "scripting"
import { loadConfig, type CFConfig } from "../core/config"

export const BASE = "https://api.cloudflare.com/client/v4"

const REQUEST_TIMEOUT_SECONDS = 30

const NETWORK_ERROR_CODE = -1

export class CFError extends Error {
  constructor(
    message: string,
    public code: number,
    public errors: any[],
  ) {
    super(message)
    this.name = "CFError"
  }
}

const AUTH_ERROR_PATTERN = /authenticat|authoriz|permission|forbidden|access denied/i

export function isAuthError(e: unknown): boolean {
  return AUTH_ERROR_PATTERN.test(e instanceof Error ? e.message : String(e))
}

export function mapAuthError(e: unknown, guidance: string): never {
  if (isAuthError(e)) {
    throw new CFError(
      guidance,
      e instanceof CFError ? e.code : 10000,
      e instanceof CFError ? e.errors : [],
    )
  }
  throw e
}

export function pickList<T>(raw: any, ...keys: string[]): T[] {
  if (Array.isArray(raw)) return raw as T[]
  if (!raw || typeof raw !== "object") return []

  for (const key of keys) {
    if (Array.isArray(raw[key])) return raw[key] as T[]
  }

  const nested = raw.result
  if (nested && nested !== raw) {
    if (Array.isArray(nested)) return nested as T[]
    for (const key of keys) {
      if (Array.isArray(nested[key])) return nested[key] as T[]
    }
  }
  return []
}

export async function getConfig(): Promise<CFConfig> {
  const cfg = await loadConfig()
  if (!cfg || !cfg.apiToken || !cfg.accountId) {
    throw new CFError("请先配置 API Token 和 Account ID", 0, [])
  }
  return cfg
}

export async function safeJson(resp: Response): Promise<any> {
  const text = await resp.text()
  const trimmed = (text ?? "").trim()

  if (!trimmed) {
    if (resp.status >= 200 && resp.status < 300) {
      return { success: true, result: null, errors: [], messages: [] }
    }
    throw new CFError(`HTTP ${resp.status}：空响应`, resp.status, [])
  }

  try {
    return JSON.parse(trimmed)
  } catch {
    const preview = trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed
    if (resp.status >= 200 && resp.status < 300) {
      return { success: true, result: null, errors: [], messages: [preview] }
    }
    throw new CFError(
      `响应 JSON 解析失败 (HTTP ${resp.status})：${preview}`,
      resp.status,
      [],
    )
  }
}

export async function cfRequest<T>(
  method: string,
  path: string,
  body?: any,
): Promise<T> {
  const cfg = await getConfig()
  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.apiToken}`,
  }
  const init: RequestInit = {
    method,
    headers,
    timeout: REQUEST_TIMEOUT_SECONDS,
  }

  if (body !== undefined) {
    init.body = JSON.stringify(body)
    headers["Content-Type"] = "application/json"
  }

  let resp: Response
  try {
    resp = await fetch(BASE + path, init)
  } catch (e) {

    throw new CFError(
      `网络请求失败（${method} ${path}）：${e instanceof Error ? e.message : String(e)}`,
      NETWORK_ERROR_CODE,
      [],
    )
  }

  const json = await safeJson(resp)

  if (json && typeof json === "object" && "success" in json && !json.success) {
    const messages = json.errors?.map((error: any) => error.message).join("; ") ?? "未知错误"
    throw new CFError(messages, resp.status, json.errors ?? [])
  }
  if (resp.status < 200 || resp.status >= 300) {
    const messages =
      json?.errors?.map((error: any) => error.message).join("; ") ??
      `HTTP ${resp.status}`
    throw new CFError(messages, resp.status, json?.errors ?? [])
  }
  return (json?.result ?? null) as T
}

export async function testConnection(): Promise<boolean> {
  try {
    const cfg = await getConfig()
    const resp = await fetch(`${BASE}/accounts/${cfg.accountId}/workers/scripts`, {
      headers: { Authorization: `Bearer ${cfg.apiToken}` },
      timeout: REQUEST_TIMEOUT_SECONDS,
    })
    const json = await safeJson(resp)
    return json.success === true
  } catch {
    return false
  }
}
