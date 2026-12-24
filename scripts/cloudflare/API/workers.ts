import { fetch } from "scripting"
import {
  BASE, CFError, cfRequest, getConfig, isAuthError, mapAuthError, safeJson,
} from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

function mapWorkerAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare Workers 权限。" +
      "请在 API Token 中添加 Account → Workers Scripts：读取 / 编辑。",
  )
}

export interface WorkerScript {
  id: string
  etag: string
  created_on: string
  modified_on: string
  usage_model: string
}

export interface WorkerCodeEntry {
  name: string
  contentType: string
  format: WorkerFormat
}

export interface WorkerDetail {
  accountId: string
  script: string
  mainModule?: string
  etag: string
  size: number
  modified_on: string
  usage_model: string
  placement_mode?: string
  dispatch_namespace?: string
  bindings?: Binding[]
  migrations?: Record<string, any>
  modules?: Array<{ name: string; content: string }>
  codeEntry?: WorkerCodeEntry
}

export interface Binding {
  type: string
  name: string
  text?: string
  namespace_id?: string
  namespace?: string
  class_name?: string
  dataset_name?: string
  bucket_name?: string
  id?: string
  index_name?: string
  service?: string
  environment?: string
  script_name?: string
  [key: string]: any
}

const MODULE_ONLY_BINDING_TYPES = new Set([
  "d1",
  "r2_bucket",
  "durable_object_namespace",
  "service",
  "queue",
  "vectorize",
  "ai",
  "browser",
  "hyperdrive",
  "dispatch_namespace",
  "assets",
  "workflow",
])

function bindingNeedsModule(b: Binding): boolean {
  return MODULE_ONLY_BINDING_TYPES.has(String(b.type || "").toLowerCase())
}

function detectModuleWorker(
  script: string,
  opts?: { mainModule?: string; bindings?: Binding[]; forceModule?: boolean }
): boolean {
  if (opts?.forceModule) return true
  if (opts?.bindings?.some(bindingNeedsModule)) return true
  if (opts?.mainModule && /\.(mjs|ts)$/i.test(opts.mainModule)) return true
  if (/\bexport\s+default\b/.test(script)) return true
  if (/\bexport\s+(\{|async\s+function|function|class|const|let|var)\b/.test(script)) return true
  if (/\bimport\s+/.test(script) && !/\bimportScripts\s*\(/.test(script)) return true
  return false
}

function normalizeBindingForWrite(b: Binding): Binding {
  const out: Binding = { type: b.type, name: b.name }
  const copyKeys = [
    "text",
    "namespace_id",
    "namespace",
    "class_name",
    "dataset_name",
    "bucket_name",
    "id",
    "database_id",
    "index_name",
    "service",
    "environment",
    "script_name",
    "json",
    "store_id",
    "pipeline",
    "queue_name",
    "outbound",
  ] as const
  for (const k of copyKeys) {
    if (b[k] !== undefined && b[k] !== null && b[k] !== "") out[k] = b[k]
  }
  if (String(out.type).toLowerCase() === "d1" && !out.id && out.database_id) {
    out.id = out.database_id
  }
  return out
}

export interface WorkersDevDomain {
  hostname: string | null
  isEnabled: boolean | null
}

interface WorkerSubdomainSettings {
  enabled: boolean
  previews_enabled: boolean
}

const WORKER_CODE_TIMEOUT_SECONDS = 30
const DNS_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

interface MultipartPart {
  name: string
  contentType?: string
  body: string
}

function extractBoundary(contentType: string | null): string | null {
  if (!contentType) return null
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType)
  return m ? (m[1] ?? m[2]) : null
}

function parseMultipartPart(chunk: string): MultipartPart | undefined {
  const separator = /\r?\n\r?\n/.exec(chunk)
  if (!separator) return undefined

  const headers = new Map<string, string>()
  for (const line of chunk.slice(0, separator.index).split(/\r?\n/)) {
    const colon = line.indexOf(":")
    if (colon <= 0) return undefined
    const key = line.slice(0, colon).trim().toLowerCase()
    if (headers.has(key)) return undefined
    headers.set(key, line.slice(colon + 1).trim())
  }

  const disposition = headers.get("content-disposition") ?? ""
  const name = /(?:^|;\s*)name="([^"]+)"/i.exec(disposition)?.[1]
  if (!name) return undefined
  const body = chunk.slice(separator.index + separator[0].length).replace(/\r?\n$/, "")
  return { name, contentType: headers.get("content-type"), body }
}

function parseMultipart(raw: string, boundary: string): { parts: MultipartPart[]; isComplete: boolean } {
  const escapedBoundary = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const delimiter = new RegExp(`^--${escapedBoundary}(--)?[ \\t]*(?:\\r?\\n|$)`, "gm")
  const parts: MultipartPart[] = []
  const seen = new Set<string>()
  let previousEnd: number | undefined
  let hasInvalidPart = false

  for (const match of raw.matchAll(delimiter)) {
    if (previousEnd !== undefined) {
      const part = parseMultipartPart(raw.slice(previousEnd, match.index))
      if (!part || seen.has(part.name)) hasInvalidPart = true
      if (part) {
        seen.add(part.name)
        parts.push(part)
      }
    }
    if (match[1]) return { parts, isComplete: !hasInvalidPart && parts.length > 0 }
    previousEnd = match.index + match[0].length
  }
  return { parts, isComplete: false }
}

function getJavaScriptEntry(name: string, contentType: string | undefined): WorkerCodeEntry | undefined {
  if (name === "metadata" || !/^[A-Za-z0-9_./@+-]+$/.test(name)) return undefined
  const mime = contentType?.split(";", 1)[0]?.trim().toLowerCase()
  if (mime === "application/javascript+module" || mime === "text/javascript+module") {
    return { name, contentType: mime, format: "module" }
  }
  if (mime === "application/javascript" || mime === "text/javascript") {
    return { name, contentType: mime, format: "service" }
  }

  if (!mime) {
    if (/\.mjs$/i.test(name)) return { name, contentType: "application/javascript+module", format: "module" }
    if (/\.(js|cjs)$/i.test(name)) return { name, contentType: "application/javascript", format: "service" }
  }
  return undefined
}

function extractWorkerFromParts(parts: MultipartPart[], isComplete: boolean): {
  script: string
  mainModule: string
  modules: Array<{ name: string; content: string }>
  codeEntry?: WorkerCodeEntry
  metadata: any
} {
  let metadata: any = {}
  const modules: Array<{ name: string; content: string }> = []

  for (const p of parts) {
    if (p.name === "metadata") {
      try {
        const value = JSON.parse(p.body)
        if (!value || typeof value !== "object" || Array.isArray(value)) isComplete = false
        else metadata = value
      } catch {
        isComplete = false
      }
      continue
    }
    modules.push({ name: p.name, content: p.body })
  }

  const preferred =
    metadata.main_module ??
    metadata.mainModule ??
    metadata.body_part ??
    null

  let main =
    (preferred && modules.find(m => m.name === preferred)) ||
    modules.find(m => /^(index|main|worker|src\/index)\.(js|mjs|ts|cjs)$/i.test(m.name)) ||
    modules[0]

  if (!main) {
    throw new CFError("未能从 Worker 响应中解析出脚本内容", 200, [])
  }

  const mainPart = parts.find(part => part.name === main.name && part.name !== "metadata")
  const entry = getJavaScriptEntry(main.name, mainPart?.contentType)
  const expectedModule = metadata.main_module ?? metadata.mainModule
  const expectedService = metadata.body_part
  const hasConflictingEntry = (preferred != null && preferred !== main.name)
    || (expectedModule != null && entry?.format !== "module")
    || (expectedService != null && entry?.format !== "service")
  const partCount = parts.filter(part => part.name !== "metadata").length

  let calibrated = entry
  if (calibrated && expectedModule == null && expectedService == null) {
    const mimeDeclared = mainPart?.contentType?.split(";", 1)[0]?.trim().toLowerCase()
    const mimeIsJs = mimeDeclared === "application/javascript+module"
      || mimeDeclared === "text/javascript+module"
      || mimeDeclared === "application/javascript"
      || mimeDeclared === "text/javascript"
    if (!mimeIsJs) {
      const sniffedModule = detectModuleWorker(main.content)
      const sniffedFormat: WorkerFormat = sniffedModule ? "module" : "service"
      if (sniffedFormat !== calibrated.format) {
        calibrated = {
          ...calibrated,
          contentType: sniffedModule ? "application/javascript+module" : "application/javascript",
          format: sniffedFormat,
        }
      }
    }
  }

  return {
    script: main.content,
    mainModule: main.name,
    modules,
    codeEntry: isComplete && partCount === 1 && !hasConflictingEntry ? calibrated : undefined,
    metadata,
  }
}

export function decodeWorkerCodeMultipart(text: string, boundary: string) {
  const { parts, isComplete } = parseMultipart(text, boundary)
  return extractWorkerFromParts(parts, isComplete)
}

export async function getCachedWorkers(): Promise<WorkerScript[] | null> {
  return getCachedResourceList<WorkerScript>("workers")
}

export async function listWorkers(options?: { force?: boolean }): Promise<WorkerScript[]> {
  return fetchCachedResourceList<WorkerScript>(
    "workers",
    async () => {
      const cfg = await getConfig()
      try {
        return await cfRequest<WorkerScript[]>(
          "GET",
          `/accounts/${cfg.accountId}/workers/scripts`
        )
      } catch (e) {
        mapWorkerAuthError(e)
      }
    },
    options,
  )
}

 async function getWorkerSettings(name: string): Promise<any> {
  try {
    return await cfRequest(
      "GET",
      `/accounts/${(await getConfig()).accountId}/workers/scripts/${encodeURIComponent(name)}/settings`
    )
  } catch {
    return null
  }
}

export async function getWorker(name: string): Promise<WorkerDetail> {
  try {
    return await fetchWorkerDetail(name)
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

async function fetchWorkerDetail(name: string, options?: {
  config: Awaited<ReturnType<typeof getConfig>>
}): Promise<WorkerDetail> {
  const cfg = options?.config ?? await getConfig()
  const path = `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(name)}`
  const settingsPromise = options ? Promise.resolve(undefined) : getWorkerSettings(name)
  const resp = await fetch(BASE + path, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      Accept: "*/*",
    },
    timeout: WORKER_CODE_TIMEOUT_SECONDS,
  })

  const etag = resp.headers.get("etag") ?? ""
  const contentTypeHeader = resp.headers.get("content-type") ?? ""
  const contentType = contentTypeHeader.toLowerCase()
  const text = await resp.text()

  if (!resp.ok) {
    try {
      const errJson = JSON.parse(text)
      const msgs = errJson.errors?.map((e: any) => e.message).join("; ") ?? text
      throw new CFError(msgs, resp.status, errJson.errors ?? [])
    } catch (e) {
      if (e instanceof CFError) throw e
      throw new CFError(`获取 Worker 失败 (HTTP ${resp.status})`, resp.status, [])
    }
  }

  let script = ""
  let mainModule: string | undefined
  let modules: Array<{ name: string; content: string }> | undefined
  let codeEntry: WorkerCodeEntry | undefined
  let metadata: any = {}

  if (contentType.includes("multipart/") || text.trimStart().startsWith("--")) {
    let boundary = extractBoundary(contentTypeHeader)
    if (!boundary) {
      const firstLine = text.replace(/\r\n/g, "\n").split("\n")[0] ?? ""
      if (firstLine.startsWith("--")) boundary = firstLine.slice(2).replace(/--$/, "")
    }
    if (!boundary) {
      throw new CFError("multipart 响应缺少 boundary", resp.status, [])
    }
    const extracted = decodeWorkerCodeMultipart(text, boundary)
    script = extracted.script
    mainModule = extracted.mainModule
    modules = extracted.modules
    codeEntry = extracted.codeEntry
    metadata = extracted.metadata
  } else if (contentType.includes("application/json") || text.trimStart().startsWith("{")) {
    try {
      const json = JSON.parse(text)
      if (json.success === false) {
        const msgs = json.errors?.map((e: any) => e.message).join("; ") ?? "未知错误"
        throw new CFError(msgs, resp.status, json.errors ?? [])
      }
      if (typeof json.result === "string") {
        script = json.result
      } else if (json.result?.script) {
        script = json.result.script
        metadata = json.result
      } else {
        script = text
      }
    } catch (e) {
      if (e instanceof CFError) throw e
      script = text
    }
  } else {
    script = text
    const moduleHeader = resp.headers.get("cf-worker-main-module-part")
    const bodyHeader = resp.headers.get("cf-worker-body-part")
    if (moduleHeader && !bodyHeader) {
      const entry = getJavaScriptEntry(moduleHeader, contentType)
      if (entry?.format === "module") codeEntry = entry
    } else if (bodyHeader && !moduleHeader) {
      codeEntry = getJavaScriptEntry(bodyHeader, contentType)
      if (codeEntry?.format !== "service") codeEntry = undefined
    }
    mainModule = bodyHeader ?? moduleHeader ?? undefined
  }

  const settings = await settingsPromise
  const bindings: Binding[] | undefined =
    settings?.bindings ?? metadata?.bindings ?? undefined

  return {
    accountId: cfg.accountId,
    script,
    mainModule,
    etag,
    size: script.length,
    modified_on: settings?.modified_on ?? metadata?.modified_on ?? "",
    usage_model: settings?.usage_model ?? metadata?.usage_model ?? "",
    placement_mode: settings?.placement_mode ?? metadata?.placement_mode,
    bindings,
    migrations: settings?.migrations ?? metadata?.migrations,
    modules,
    codeEntry,
  }
}

 async function patchWorkerSettings(
  name: string,
  patch: { bindings?: Binding[] }
): Promise<any> {
  const cfg = await getConfig()
  const body: Record<string, any> = {}
  if (patch.bindings) {
    body.bindings = patch.bindings.map(normalizeBindingForWrite)
  }
  try {
    return await cfRequest(
      "PATCH",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(name)}/settings`,
      body
    )
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

export async function putWorker(
  name: string,
  script: string,
  opts?: { mainModule?: string; bindings?: Binding[]; forceModule?: boolean }
): Promise<void> {
  const cfg = await getConfig()

  let bindings = opts?.bindings
  if (!bindings) {
    try {
      const existing = await getWorker(name)
      bindings = existing.bindings
      if (!opts?.mainModule && existing.mainModule) {
        opts = { ...opts, mainModule: existing.mainModule }
      }
    } catch {
    }
  }

  const isModule = detectModuleWorker(script, {
    mainModule: opts?.mainModule,
    bindings,
    forceModule: opts?.forceModule,
  })
  const mainModule = opts?.mainModule ?? (isModule ? "index.js" : "worker.js")
  const boundary = `----ScriptingCF${Date.now().toString(16)}`

  const metadata: any = {}
  if (isModule) {
    metadata.main_module = mainModule
  } else {
    metadata.body_part = mainModule
  }
  if (bindings && bindings.length > 0) {
    metadata.bindings = bindings.map(normalizeBindingForWrite)
  }

  const contentType = isModule ? "application/javascript+module" : "application/javascript"

  const parts: string[] = []
  parts.push(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="metadata"\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n`
  )
  parts.push(
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${mainModule}"; filename="${mainModule}"\r\n` +
    `Content-Type: ${contentType}\r\n\r\n` +
    `${script}\r\n`
  )
  parts.push(`--${boundary}--\r\n`)

  const resp = await fetch(
    `${BASE}/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`,
      },
      body: parts.join(""),
    }
  )
  const json = await safeJson(resp)
  if (!json.success) {
    const msgs = json.errors?.map((e: any) => e.message).join("; ") ?? "未知错误"
    mapWorkerAuthError(new CFError(msgs, resp.status, json.errors ?? []))
  }
}

export type WorkerFormat = "module" | "service"

export function getWorkerCodeDeploymentRestriction(detail: WorkerDetail): string | undefined {
  if ((detail.modules?.length ?? 0) > 1) return "多文件 Worker 可编辑或复制，但此处暂不支持部署。"
  if (!detail.codeEntry) {
    const partCount = detail.modules?.length ?? 0
    if (partCount === 0) return "响应中未包含可部署的代码分块，已停用部署。"
    if (!detail.mainModule) return "无法确认 Worker 入口文件，已停用部署。"
    return "无法确认入口格式（服务端未声明模块/脚本类型），已停用部署。"
  }
  return undefined
}

export interface WorkerCodeUpload {
  body: Data
  contentType: string
}

export function buildWorkerCodeUpload(source: string, entry: WorkerCodeEntry): WorkerCodeUpload {
  const entryKey = entry.format === "module" ? "main_module" : "body_part"
  const metadata = JSON.stringify({ [entryKey]: entry.name })
  const boundary = `----ScriptingCFUpload${Date.now().toString(16)}`

  const text =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="metadata"\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="${entry.name}"; filename="${entry.name}"\r\n` +
    `Content-Type: ${entry.contentType}\r\n\r\n` +
    `${source}\r\n` +
    `--${boundary}--\r\n`
  const body = Data.fromRawString(text)
  if (!body) throw new CFError("无法编码源码", 0, [])
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

export async function updateWorkerCode(name: string, source: string, baseline: WorkerDetail): Promise<void> {
  try {
    const cfg = await getConfig()
    if (cfg.accountId !== baseline.accountId) {
      throw new CFError("Cloudflare 账号已切换，请复制编辑稿后重新打开。", 0, [])
    }
    if (!source.trim()) throw new CFError("源码不能为空", 0, [])
    const latest = await fetchWorkerDetail(name, { config: cfg })
    const restriction = getWorkerCodeDeploymentRestriction(latest)
    const entry = latest.codeEntry
    if (restriction || !entry) throw new CFError(restriction ?? "无法确认入口格式", 0, [])
    const etagChanged = Boolean(baseline.etag && latest.etag && baseline.etag !== latest.etag)
    const sourceChanged = latest.script.replace(/\r\n?/g, "\n") !== baseline.script.replace(/\r\n?/g, "\n")
    const entryChanged = baseline.codeEntry?.name !== entry.name || baseline.codeEntry?.format !== entry.format
    if (etagChanged || sourceChanged || entryChanged) {
      throw new CFError("线上源码或入口已变化，请复制编辑稿后刷新并重新打开。", 0, [])
    }

    const upload = buildWorkerCodeUpload(source, entry)
    const path = `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(name)}/content`
    const resp = await fetch(BASE + path, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": upload.contentType,
      },
      body: upload.body,
      timeout: WORKER_CODE_TIMEOUT_SECONDS,
      handleRedirect: async () => null,
    })
    const json: { success?: boolean; errors?: Array<{ message?: string }> } | null = await resp.json().catch(() => null)
    if (!resp.ok || json?.success !== true) {
      const errors = Array.isArray(json?.errors) ? json.errors : []
      const fallback = resp.ok ? "未能确认部署结果，请先刷新 Worker" : `HTTP ${resp.status}`
      throw new CFError(errors[0]?.message ?? fallback, resp.status, errors)
    }
  } catch (error) {
    mapWorkerAuthError(error)
  }
}

export async function createWorker(
  name: string,
  format: WorkerFormat = "module",
): Promise<void> {
  const workerName = name.trim()
  if (!workerName) {
    throw new CFError("请输入 Worker 名称", 0, [])
  }

  const isModule = format === "module"
  const script = isModule
    ? `export default {\n  async fetch(request) {\n    return new Response("Hello from ${workerName}!")\n  },\n}\n`
    : `addEventListener("fetch", event => {\n  event.respondWith(new Response("Hello from ${workerName}!"))\n})\n`

  await putWorker(workerName, script, {
    mainModule: isModule ? "index.js" : "worker.js",
    bindings: [],
  })
  invalidateResourceCache("workers")
}

export async function deleteWorker(name: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(name)}`
    )
    invalidateResourceCache("workers")
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

async function loadWorkerBindings(workerName: string): Promise<Binding[]> {
  const settings = await getWorkerSettings(workerName)
  if (Array.isArray(settings?.bindings)) return settings.bindings as Binding[]
  try {
    const detail = await getWorker(workerName)
    return detail.bindings ?? []
  } catch {
    return []
  }
}

export async function savePlainTextEnv(
  workerName: string,
  key: string,
  value: string
): Promise<void> {
  const name = key.trim()
  if (!name) throw new CFError("变量名不能为空", 0, [])

  const currentBindings = await loadWorkerBindings(workerName)
  const next = currentBindings.filter(b => b.name !== name)
  next.push({
    type: "plain_text",
    name,
    text: value,
  })

  try {
    await patchWorkerSettings(workerName, { bindings: next })
  } catch (e) {
    const detail = await getWorker(workerName)
    await putWorker(workerName, detail.script, {
      mainModule: detail.mainModule,
      bindings: next,
      forceModule: next.some(bindingNeedsModule) || !!detail.mainModule,
    })
  }
}

export async function deletePlainTextEnv(
  workerName: string,
  key: string
): Promise<void> {
  const name = key.trim()
  if (!name) throw new CFError("变量名不能为空", 0, [])

  const currentBindings = await loadWorkerBindings(workerName)
  const filtered = currentBindings.filter(
    b => !(b.name === name && b.type === "plain_text")
  )

  try {
    await patchWorkerSettings(workerName, { bindings: filtered })
  } catch {
    const detail = await getWorker(workerName)
    await putWorker(workerName, detail.script, {
      mainModule: detail.mainModule,
      bindings: filtered,
      forceModule: filtered.some(bindingNeedsModule) || !!detail.mainModule,
    })
  }
}

function getWorkerSubdomainPath(accountId: string, name: string): string {
  return `/accounts/${accountId}/workers/scripts/${encodeURIComponent(name)}/subdomain`
}

export async function getWorkersDevDomain(name: string): Promise<WorkersDevDomain> {
  const { accountId } = await getConfig()
  const workersPath = `/accounts/${accountId}/workers`
  const [account, script] = await Promise.allSettled([
    cfRequest<{ subdomain: string }>("GET", `${workersPath}/subdomain`),
    cfRequest<WorkerSubdomainSettings>("GET", getWorkerSubdomainPath(accountId, name)),
  ])

  const subdomain = account.status === "fulfilled" ? account.value?.subdomain : null
  const enabled = script.status === "fulfilled" ? script.value?.enabled : null
  const hasValidHostname = typeof subdomain === "string" &&
    subdomain.trim() === subdomain && DNS_LABEL_PATTERN.test(subdomain) &&
    name.trim() === name && DNS_LABEL_PATTERN.test(name)
  const hostname = hasValidHostname ? `${name}.${subdomain}.workers.dev`.toLowerCase() : null

  return { hostname, isEnabled: typeof enabled === "boolean" ? enabled : null }
}

export async function setWorkersDevEnabled(name: string, options: { isEnabled: boolean }): Promise<void> {
  const { accountId } = await getConfig()
  const path = getWorkerSubdomainPath(accountId, name)

  try {
    const current = await cfRequest<WorkerSubdomainSettings>("GET", path)
    if (typeof current?.enabled !== "boolean") {
      throw new Error("无法确认默认域名的当前状态，未提交变更")
    }
    if (current.enabled === options.isEnabled) return
    if (typeof current?.previews_enabled !== "boolean") {
      throw new Error("无法确认预览地址的当前设置，未提交变更")
    }

    const updated = await cfRequest<WorkerSubdomainSettings>("POST", path, {
      enabled: options.isEnabled,
      previews_enabled: current.previews_enabled,
    })
    if (updated?.enabled !== options.isEnabled || updated?.previews_enabled !== current.previews_enabled) {
      throw new Error("Cloudflare 未确认预期设置，请检查当前状态")
    }
  } catch (error) {
    if ((error instanceof CFError && (error.code === 401 || error.code === 403)) || isAuthError(error)) {
      throw new Error("请确认 API 令牌具有 Workers Scripts 编辑权限，并可访问此 Worker")
    }
    throw error
  }
}

export interface CustomDomain {
  id: string
  zone_id: string
  zone_name: string
  hostname: string
  service: string
  environment: string
}

export async function listCustomDomains(): Promise<CustomDomain[]> {
  const cfg = await getConfig()
  try {
    const result = await cfRequest<CustomDomain[]>(
      "GET",
      `/accounts/${cfg.accountId}/workers/domains`
    )
    return result ?? []
  } catch (e) {

    if (isAuthError(e)) mapWorkerAuthError(e)
    return []
  }
}

export async function putCustomDomain(
  hostname: string,
  service: string,
  zoneId?: string,
): Promise<CustomDomain> {
  const cfg = await getConfig()
  try {
    return await cfRequest<CustomDomain>("PUT", `/accounts/${cfg.accountId}/workers/domains`, {
      hostname,
      service,
      environment: "production",
      ...(zoneId ? { zone_id: zoneId } : {}),
    })
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

export async function deleteCustomDomain(domainId: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/workers/domains/${encodeURIComponent(domainId)}`
    )
  } catch (e) {
    mapWorkerAuthError(e)
  }
}
