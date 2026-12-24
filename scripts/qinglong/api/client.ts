import { FormData, fetch } from "scripting"
import type { ApiResponse, MultiServerConfig, Server, TokenData } from "./types"

const OLD_SETTINGS_KEY = "ql.settings"
const SERVERS_KEY = "ql.servers"
const TOKEN_BUFFER_MS = 60_000
const DEFAULT_TIMEOUT_MS = 20_000
const ADMIN_TOKEN_FALLBACK_TTL_MS = 12 * 3600_000

const inFlightOpenTokens = new Map<string, Promise<string>>()
const inFlightAdminTokens = new Map<string, Promise<string>>()

export class ApiError extends Error {
  status?: number
  code?: number

  constructor(message: string, options: { status?: number; code?: number } = {}) {
    super(message)
    this.name = "ApiError"
    this.status = options.status
    this.code = options.code
  }
}

export function isRouteUnsupportedError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  return (
    err.status === 404 ||
    err.status === 405 ||
    err.status === 410 ||
    err.status === 501 ||
    err.code === 404 ||
    err.code === 405 ||
    err.code === 410 ||
    err.code === 501
  )
}

export function isAuthError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false
  return (
    err.status === 401 ||
    err.status === 403 ||
    err.code === 401 ||
    err.code === 403
  )
}

export function unwrapList<T>(data: T[] | { data?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === "object" && Array.isArray(data.data)) return data.data
  return []
}

function generateId(): string {
  return "srv_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function tokenStorageKey(serverId: string): string {
  return `ql.token.${serverId || "default"}`
}

function adminTokenStorageKey(serverId: string): string {
  return `ql.adminToken.${serverId || "default"}`
}

function parseJwtExpirationMs(token: string): number | null {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) return null
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4)
    if (typeof atob !== "function") return null
    const json = JSON.parse(atob(padded)) as { exp?: unknown }
    if (typeof json.exp === "number" && Number.isFinite(json.exp) && json.exp > 0) {
      return json.exp < 10_000_000_000 ? json.exp * 1000 : json.exp
    }
  } catch {
    return null
  }
  return null
}

async function fetchWithTimeout(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown },
  timeoutMs = DEFAULT_TIMEOUT_MS,
) {
  const controller = typeof AbortController === "function" ? new AbortController() : null
  let timer: number | undefined

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      try {
        controller?.abort()
      } catch {}
      reject(new ApiError(`请求超时（>${Math.round(timeoutMs / 1000)}s），请检查网络或面板状态`, { status: 408 }))
    }, timeoutMs)
  })

  const fetchInit: Record<string, unknown> = { ...init }
  if (controller) {
    fetchInit.signal = controller.signal
  }

  try {
    return await Promise.race([
      fetch(url, fetchInit as Parameters<typeof fetch>[1]),
      timeoutPromise,
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export function getMultiServerConfig(): MultiServerConfig {
  const stored = Storage.get<MultiServerConfig>(SERVERS_KEY)
  if (stored && Array.isArray(stored.servers) && stored.servers.length > 0) {
    const activeExists = stored.servers.some(s => s.id === stored.activeId)
    return {
      activeId: activeExists ? stored.activeId : stored.servers[0].id,
      servers: stored.servers,
    }
  }

  const oldSettings = Storage.get<{
    baseUrl: string
    clientId: string
    clientSecret: string
    adminUsername?: string
    adminPassword?: string
  }>(OLD_SETTINGS_KEY)

  if (oldSettings && oldSettings.baseUrl) {
    const defaultServer: Server = {
      id: "srv_default",
      name: "默认面板",
      baseUrl: normalizeUrl(oldSettings.baseUrl),
      clientId: oldSettings.clientId.trim(),
      clientSecret: oldSettings.clientSecret.trim(),
      adminUsername: oldSettings.adminUsername?.trim() || undefined,
      adminPassword: oldSettings.adminPassword?.trim() || undefined,
      createdAt: Date.now(),
    }
    const config: MultiServerConfig = {
      activeId: defaultServer.id,
      servers: [defaultServer],
    }
    const saved = saveMultiServerConfig(config)
    if (saved) {
      Storage.remove(OLD_SETTINGS_KEY)
    }
    return config
  }

  return {
    activeId: "",
    servers: [],
  }
}

export function saveMultiServerConfig(config: MultiServerConfig): boolean {
  return Storage.set(SERVERS_KEY, config)
}

export function getSettings(): Server {
  const config = getMultiServerConfig()
  const active = config.servers.find(s => s.id === config.activeId)
  if (active) return active
  return {
    id: "",
    name: "尚未配置",
    baseUrl: "",
    clientId: "",
    clientSecret: "",
  }
}

export function switchActiveServer(id: string): void {
  const config = getMultiServerConfig()
  if (config.servers.some(s => s.id === id)) {
    config.activeId = id
    saveMultiServerConfig(config)
  }
}

export function saveServer(server: Server): Server {
  const config = getMultiServerConfig()
  const cleanServer: Server = {
    id: server.id || generateId(),
    name: server.name.trim() || "青龙面板",
    baseUrl: normalizeUrl(server.baseUrl),
    clientId: server.clientId.trim(),
    clientSecret: server.clientSecret.trim(),
    adminUsername: server.adminUsername?.trim() || undefined,
    adminPassword: server.adminPassword?.trim() || undefined,
    createdAt: server.createdAt || Date.now(),
  }

  const idx = config.servers.findIndex(s => s.id === cleanServer.id)
  if (idx >= 0) {
    config.servers[idx] = cleanServer
  } else {
    config.servers.push(cleanServer)
  }

  if (!config.activeId || !config.servers.some(s => s.id === config.activeId)) {
    config.activeId = cleanServer.id
  }

  saveMultiServerConfig(config)
  Storage.remove(tokenStorageKey(cleanServer.id))
  Storage.remove(adminTokenStorageKey(cleanServer.id))
  Storage.remove(tokenStorageKey(""))
  return cleanServer
}

export function deleteServer(id: string): void {
  const config = getMultiServerConfig()
  config.servers = config.servers.filter(s => s.id !== id)
  if (config.activeId === id) {
    config.activeId = config.servers.length > 0 ? config.servers[0].id : ""
  }
  saveMultiServerConfig(config)
  Storage.remove(tokenStorageKey(id))
  Storage.remove(adminTokenStorageKey(id))
}

export function reorderServers(servers: Server[]): void {
  const config = getMultiServerConfig()
  const byId = new Map(config.servers.map(s => [s.id, s]))
  const next: Server[] = []
  for (const item of servers) {
    const existing = byId.get(item.id)
    if (existing) {
      next.push(existing)
      byId.delete(item.id)
    }
  }
  for (const left of byId.values()) next.push(left)
  config.servers = next
  if (!config.servers.some(s => s.id === config.activeId)) {
    config.activeId = config.servers[0]?.id ?? ""
  }
  saveMultiServerConfig(config)
}

export function hasAdminCredentials(): boolean {
  const s = getSettings()
  return !!(s.adminUsername?.trim() && s.adminPassword?.trim())
}

export function validateSettings(s: Partial<Server>): string | null {
  if (!s.baseUrl?.trim()) return "请填写面板地址"
  if (!/^https?:\/\//i.test(s.baseUrl.trim())) return "地址需以 http:// 或 https:// 开头"
  if (!s.clientId?.trim()) return "请填写 Client ID"
  if (!s.clientSecret?.trim()) return "请填写 Client Secret"
  return null
}

export async function testConnection(s: Server): Promise<void> {
  const err = validateSettings(s)
  if (err) throw new Error(err)
  await requestOpenToken(s)
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const settings = getSettings()
  const err = validateSettings(settings)
  if (err) throw new Error(err + "（请先在设置中配置并保存面板）")

  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  let token = await fetchToken(settings)
  let res = await openFetch(settings, normalizedPath, options, token)
  let payload = await readJson<T>(res)

  if (res.status === 401 || payload.code === 401) {
    Storage.remove(tokenStorageKey(settings.id))
    token = await fetchToken(settings, true)
    res = await openFetch(settings, normalizedPath, options, token)
    payload = await readJson<T>(res)
  }

  if (!res.ok || payload.code !== 200) {
    throw new ApiError(extractErrorMessage(payload, res.status), {
      status: res.status,
      code: typeof payload.code === "number" ? payload.code : undefined,
    })
  }
  return payload.data
}

export async function apiFormData<T = unknown>(
  path: string,
  formFactory: FormData | (() => FormData),
  options: { method?: string; timeoutMs?: number } = {},
): Promise<T> {
  const settings = getSettings()
  const err = validateSettings(settings)
  if (err) throw new Error(err + "（请先在设置中配置并保存面板）")

  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  const buildForm = () => (typeof formFactory === "function" ? formFactory() : formFactory)
  const canRetry = typeof formFactory === "function"

  let token = await fetchToken(settings)
  let res = await openFormFetch(settings, normalizedPath, buildForm(), options, token)
  let payload = await readJson<T>(res)

  if (canRetry && (res.status === 401 || payload.code === 401)) {
    Storage.remove(tokenStorageKey(settings.id))
    token = await fetchToken(settings, true)
    res = await openFormFetch(settings, normalizedPath, buildForm(), options, token)
    payload = await readJson<T>(res)
  }

  if (!res.ok || payload.code !== 200) {
    throw new ApiError(extractErrorMessage(payload, res.status), {
      status: res.status,
      code: typeof payload.code === "number" ? payload.code : undefined,
    })
  }
  return payload.data
}

function openFetch(
  settings: Server,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number },
  token: string,
) {
  const url = `${normalizeUrl(settings.baseUrl)}/open${path}`
  return fetchWithTimeout(
    url,
    {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    options.timeoutMs,
  )
}

function openFormFetch(
  settings: Server,
  path: string,
  form: FormData,
  options: { method?: string; timeoutMs?: number },
  token: string,
) {
  const url = `${normalizeUrl(settings.baseUrl)}/open${path}`
  return fetchWithTimeout(
    url,
    {
      method: options.method ?? "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: form,
    },
    options.timeoutMs ?? 60_000,
  )
}

async function requestOpenToken(server: Server): Promise<{ token: string; expiration: number }> {
  const q = new URLSearchParams({
    client_id: server.clientId.trim(),
    client_secret: server.clientSecret.trim(),
  })
  const res = await fetchWithTimeout(
    `${normalizeUrl(server.baseUrl)}/open/auth/token?${q}`,
    { headers: { Accept: "application/json" } },
  )
  const payload = await readJson<TokenData>(res)
  if (!res.ok || payload.code !== 200 || !payload.data?.token) {
    throw new ApiError(payload.message || `获取 Token 失败 HTTP ${res.status}`, {
      status: res.status,
      code: typeof payload.code === "number" ? payload.code : undefined,
    })
  }

  const rawExp = payload.data.expiration
  const expiration =
    typeof rawExp === "number" && rawExp > 0
      ? (rawExp < 10_000_000_000 ? rawExp * 1000 : rawExp)
      : (parseJwtExpirationMs(payload.data.token) ?? Date.now() + ADMIN_TOKEN_FALLBACK_TTL_MS)

  return { token: payload.data.token, expiration }
}

async function fetchToken(server: Server, forceRefresh = false): Promise<string> {
  const tokenKey = tokenStorageKey(server.id)
  if (!forceRefresh) {
    const cached = Storage.get<{ token: string; expiration: number }>(tokenKey)
    if (cached && cached.expiration > Date.now() + TOKEN_BUFFER_MS) {
      return cached.token
    }
  }

  const pending = inFlightOpenTokens.get(tokenKey)
  if (pending && !forceRefresh) return pending

  const promise = (async () => {
    const data = await requestOpenToken(server)
    Storage.set(tokenKey, data)
    return data.token
  })()

  inFlightOpenTokens.set(tokenKey, promise)
  try {
    return await promise
  } finally {
    if (inFlightOpenTokens.get(tokenKey) === promise) {
      inFlightOpenTokens.delete(tokenKey)
    }
  }
}

function summarizeRawError(raw: string, status: number): string {
  const trimmed = raw.trim()
  if (!trimmed) return `无法解析响应 HTTP ${status}`
  if (/^\s*<!doctype|^\s*<html/i.test(trimmed)) {
    return `服务端返回了 HTML 页面（HTTP ${status}），请检查面板地址、反向代理或服务状态`
  }
  const singleLine = trimmed.replace(/\s+/g, " ")
  return singleLine.length > 200 ? `${singleLine.slice(0, 200)}…` : singleLine
}

async function readJson<T>(res: { text(): Promise<string>; status: number }): Promise<ApiResponse<T>> {
  const raw = await res.text()
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError(`响应格式异常 HTTP ${res.status}`, { status: res.status })
    }
    return parsed as ApiResponse<T>
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(summarizeRawError(raw, res.status), { status: res.status })
  }
}

function extractErrorMessage(payload: unknown, status: number): string {
  const p = payload as {
    message?: string
    validation?: Record<string, { message?: string; keys?: string[] }>
  }

  const details = p?.validation
  if (details && typeof details === "object") {
    const parts: string[] = []
    for (const [source, info] of Object.entries(details)) {
      const text = info?.message?.trim()
      if (text) parts.push(`${source}: ${text}`)
      else if (info?.keys?.length) parts.push(`${source}: ${info.keys.join(", ")}`)
    }
    if (parts.length > 0) return parts.join("\n")
  }

  return p?.message || `请求失败 HTTP ${status}`
}

export async function adminApi<T>(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const settings = getSettings()
  if (!settings.baseUrl.trim()) throw new Error("请先选择或配置面板")
  if (!settings.adminUsername?.trim() || !settings.adminPassword?.trim()) {
    throw new Error("此功能需管理员账号，请在面板设置中填写用户名与密码")
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  let token = await fetchAdminToken(settings)
  let res = await adminFetch(settings, normalizedPath, options, token)
  let payload = await readJson<T>(res)

  if (res.status === 401 || payload.code === 401) {
    Storage.remove(adminTokenStorageKey(settings.id))
    token = await fetchAdminToken(settings, true)
    res = await adminFetch(settings, normalizedPath, options, token)
    payload = await readJson<T>(res)
  }

  if (!res.ok || payload.code !== 200) {
    throw new ApiError(extractErrorMessage(payload, res.status), {
      status: res.status,
      code: typeof payload.code === "number" ? payload.code : undefined,
    })
  }
  return payload.data
}

function adminFetch(
  settings: Server,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number },
  token: string,
) {
  const url = `${normalizeUrl(settings.baseUrl)}/api${path}`
  return fetchWithTimeout(
    url,
    {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    options.timeoutMs,
  )
}

async function fetchAdminToken(server: Server, forceRefresh = false): Promise<string> {
  const adminTokenKey = adminTokenStorageKey(server.id)
  if (!forceRefresh) {
    const cached = Storage.get<{ token: string; expiration?: number; savedAt?: number }>(adminTokenKey)
    if (cached?.token) {
      const exp =
        typeof cached.expiration === "number"
          ? cached.expiration
          : (cached.savedAt ?? 0) + ADMIN_TOKEN_FALLBACK_TTL_MS
      if (exp > Date.now() + TOKEN_BUFFER_MS) {
        return cached.token
      }
    }
  }

  const pending = inFlightAdminTokens.get(adminTokenKey)
  if (pending && !forceRefresh) return pending

  const promise = (async () => {
    const res = await fetchWithTimeout(`${normalizeUrl(server.baseUrl)}/api/user/login`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        username: server.adminUsername?.trim(),
        password: server.adminPassword?.trim(),
      }),
    })
    const payload = await readJson<{ token?: string }>(res)
    if (payload.code === 420) {
      throw new ApiError(
        "管理员账号已开启两步验证（2FA），请在 OpenAPI 应用中授予 apps 权限或使用非 2FA 登录方式。",
        { status: res.status, code: 420 },
      )
    }
    if (!res.ok || payload.code !== 200 || !payload.data?.token) {
      throw new ApiError(payload.message || `管理员登录失败 HTTP ${res.status}`, {
        status: res.status,
        code: typeof payload.code === "number" ? payload.code : undefined,
      })
    }

    const token = payload.data.token
    const expiration =
      parseJwtExpirationMs(token) ?? Date.now() + ADMIN_TOKEN_FALLBACK_TTL_MS
    Storage.set(adminTokenKey, { token, expiration, savedAt: Date.now() })
    return token
  })()

  inFlightAdminTokens.set(adminTokenKey, promise)
  try {
    return await promise
  } finally {
    if (inFlightAdminTokens.get(adminTokenKey) === promise) {
      inFlightAdminTokens.delete(adminTokenKey)
    }
  }
}

export function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, "")
}
