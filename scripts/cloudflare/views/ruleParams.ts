import {
  COMPRESSION_ALGORITHMS,
  CONFIG_SETTING_DEFS,
  CUSTOM_ERROR_CONTENT_TYPES,
  type HeaderOperation,
  type RuleKind,
} from "../API"

export type ValueMode = "value" | "expression"
export type RewriteMode = "keep" | "value" | "expression"

export interface HeaderRow {
  id: string
  name: string
  operation: HeaderOperation
  mode: ValueMode
  value: string
}

export interface ConfigRow {
  key: string

  on: boolean
  choice: string
}

export interface ParamsForm {

  redirectMode: ValueMode
  redirectTarget: string
  redirectStatus: string
  redirectPreserveQuery: boolean

  rewritePathMode: RewriteMode
  rewritePath: string
  rewriteQueryMode: RewriteMode
  rewriteQuery: string

  originHost: string
  originPort: string
  originHostHeader: string
  originSni: string

  configRows: ConfigRow[]

  headers: HeaderRow[]

  algorithms: string[]

  errorMode: "content" | "asset"
  errorContentType: string
  errorContent: string
  errorAssetName: string
  errorStatus: string
}

 function newRowId(): string {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export function emptyParamsForm(): ParamsForm {
  return {
    redirectMode: "value",
    redirectTarget: "",
    redirectStatus: "301",
    redirectPreserveQuery: false,
    rewritePathMode: "keep",
    rewritePath: "",
    rewriteQueryMode: "keep",
    rewriteQuery: "",
    originHost: "",
    originPort: "",
    originHostHeader: "",
    originSni: "",
    configRows: [],
    headers: [],
    algorithms: [],
    errorMode: "content",
    errorContentType: "text/html",
    errorContent: "",
    errorAssetName: "",
    errorStatus: "",
  }
}

export function emptyHeaderRow(): HeaderRow {
  return { id: newRowId(), name: "", operation: "set", mode: "value", value: "" }
}

export function defaultConfigRow(key: string): ConfigRow {
  const def = CONFIG_SETTING_DEFS.find(d => d.key === key)
  return { key, on: true, choice: def?.options?.[0]?.value ?? "" }
}

function readValueMode(node: any): { mode: ValueMode; text: string } {
  if (node && typeof node === "object") {
    if (typeof node.expression === "string") return { mode: "expression", text: node.expression }
    if (typeof node.value === "string") return { mode: "value", text: node.value }
  }
  return { mode: "value", text: "" }
}

function writeValueMode(mode: ValueMode, text: string): Record<string, string> {
  return mode === "expression" ? { expression: text } : { value: text }
}

export function paramsToForm(kind: RuleKind, params?: Record<string, any>): ParamsForm {
  const form = emptyParamsForm()
  if (!params) return form

  switch (kind) {
    case "redirect": {
      const from = params.from_value ?? {}
      const target = readValueMode(from.target_url)
      form.redirectMode = target.mode
      form.redirectTarget = target.text
      form.redirectStatus = String(from.status_code ?? 301)
      form.redirectPreserveQuery = from.preserve_query_string === true
      break
    }
    case "url_rewrite": {
      const uri = params.uri ?? {}
      if (uri.path) {
        const p = readValueMode(uri.path)
        form.rewritePathMode = p.mode
        form.rewritePath = p.text
      }
      if (uri.query) {
        const q = readValueMode(uri.query)
        form.rewriteQueryMode = q.mode
        form.rewriteQuery = q.text
      }
      break
    }
    case "origin": {
      const origin = params.origin ?? {}
      form.originHost = typeof origin.host === "string" ? origin.host : ""
      form.originPort = typeof origin.port === "number" ? String(origin.port) : ""
      form.originHostHeader = typeof params.host_header === "string" ? params.host_header : ""
      form.originSni = typeof params.sni?.value === "string" ? params.sni.value : ""
      break
    }
    case "config": {
      const rows: ConfigRow[] = []
      for (const def of CONFIG_SETTING_DEFS) {
        if (!(def.key in params)) continue
        const raw = params[def.key]
        if (def.type === "boolean") {
          rows.push({ key: def.key, on: raw === true, choice: "" })
        } else {
          rows.push({ key: def.key, on: true, choice: String(raw ?? def.options?.[0]?.value ?? "") })
        }
      }
      form.configRows = rows
      break
    }
    case "request_header":
    case "response_header": {
      const headers = params.headers ?? {}
      form.headers = Object.keys(headers).map(name => {
        const h = headers[name] ?? {}
        const op: HeaderOperation =
          h.operation === "remove" || h.operation === "add" ? h.operation : "set"
        const v = readValueMode(h)
        return { id: newRowId(), name, operation: op, mode: v.mode, value: v.text }
      })
      break
    }
    case "compression": {
      const list = Array.isArray(params.algorithms) ? params.algorithms : []
      form.algorithms = list
        .map((a: any) => (typeof a?.name === "string" ? a.name : ""))
        .filter((n: string) => COMPRESSION_ALGORITHMS.some(x => x.name === n))
      break
    }
    case "custom_error": {
      const asset = typeof params.asset_name === "string" ? params.asset_name : ""
      form.errorMode = asset ? "asset" : "content"
      form.errorAssetName = asset
      form.errorContent = typeof params.content === "string" ? params.content : ""
      const ct = typeof params.content_type === "string" ? params.content_type : "text/html"
      form.errorContentType = CUSTOM_ERROR_CONTENT_TYPES.some(c => c.value === ct)
        ? ct
        : "text/html"
      form.errorStatus = typeof params.status_code === "number" ? String(params.status_code) : ""
      break
    }
  }
  return form
}

export interface BuildResult {
  params?: Record<string, any>

  error?: string
}

function parsePositiveInt(raw: string): number | null {
  const t = raw.trim()
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return Number.isSafeInteger(n) ? n : null
}

export function formToParams(kind: RuleKind, form: ParamsForm): BuildResult {
  switch (kind) {
    case "redirect": {
      const target = form.redirectTarget.trim()
      if (!target) {
        return { error: form.redirectMode === "expression" ? "请填写目标 URL 表达式" : "请填写目标 URL" }
      }
      const status = parsePositiveInt(form.redirectStatus)
      if (status == null || ![301, 302, 307, 308].includes(status)) {
        return { error: "状态码只能是 301 / 302 / 307 / 308" }
      }
      return {
        params: {
          from_value: {
            target_url: writeValueMode(form.redirectMode, target),
            status_code: status,
            preserve_query_string: form.redirectPreserveQuery,
          },
        },
      }
    }
    case "url_rewrite": {
      const uri: Record<string, any> = {}
      if (form.rewritePathMode !== "keep") {
        const p = form.rewritePath.trim()
        if (!p) return { error: "已选择改写路径，请填写路径内容" }
        uri.path = writeValueMode(form.rewritePathMode, p)
      }
      if (form.rewriteQueryMode !== "keep") {
        const q = form.rewriteQuery.trim()
        if (!q) return { error: "已选择改写查询字符串，请填写内容" }

        uri.query = writeValueMode(form.rewriteQueryMode, q.replace(/^\?/, ""))
      }
      if (!uri.path && !uri.query) return { error: "请至少改写路径或查询字符串之一" }
      return { params: { uri } }
    }
    case "origin": {
      const params: Record<string, any> = {}
      const origin: Record<string, any> = {}
      const host = form.originHost.trim()
      if (host) origin.host = host
      const portRaw = form.originPort.trim()
      if (portRaw) {
        const port = parsePositiveInt(portRaw)
        if (port == null || port < 1 || port > 65535) return { error: "端口需为 1–65535 的整数" }
        origin.port = port
      }
      if (Object.keys(origin).length > 0) params.origin = origin
      const hostHeader = form.originHostHeader.trim()
      if (hostHeader) params.host_header = hostHeader
      const sni = form.originSni.trim()
      if (sni) params.sni = { value: sni }
      if (Object.keys(params).length === 0) {
        return { error: "请至少填写一项回源覆盖参数" }
      }
      return { params }
    }
    case "config": {
      if (form.configRows.length === 0) return { error: "请至少添加一项要调整的设置" }
      const params: Record<string, any> = {}

      for (const def of CONFIG_SETTING_DEFS) {
        const row = form.configRows.find(r => r.key === def.key)
        if (!row) continue
        if (def.type === "boolean") {
          params[def.key] = row.on
        } else {
          if (!row.choice) return { error: `请为「${def.label}」选择一个值` }
          params[def.key] = row.choice
        }
      }
      if (Object.keys(params).length === 0) return { error: "请至少添加一项要调整的设置" }
      return { params }
    }
    case "request_header":
    case "response_header": {
      if (form.headers.length === 0) return { error: "请至少添加一个要处理的头" }
      const headers: Record<string, any> = {}
      for (const row of form.headers) {
        const name = row.name.trim()
        if (!name) return { error: "头名称不能为空" }
        if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name)) {
          return { error: `头名称「${name}」含非法字符` }
        }
        if (headers[name]) return { error: `头「${name}」重复，同一规则内不可重复配置` }
        if (row.operation === "remove") {
          headers[name] = { operation: "remove" }
          continue
        }
        const val = row.value.trim()
        if (!val) return { error: `请填写头「${name}」的值` }
        headers[name] = { operation: row.operation, ...writeValueMode(row.mode, val) }
      }
      return { params: { headers } }
    }
    case "compression": {
      if (form.algorithms.length === 0) return { error: "请至少选择一种压缩算法" }
      const lastIdx = form.algorithms.length - 1
      for (let i = 0; i < form.algorithms.length; i++) {
        const def = COMPRESSION_ALGORITHMS.find(x => x.name === form.algorithms[i])
        if (def?.terminal && i !== lastIdx) {
          return { error: `「${def.label}」只能放在算法列表末位` }
        }
      }
      return { params: { algorithms: form.algorithms.map(name => ({ name })) } }
    }
    case "custom_error": {
      const params: Record<string, any> = {}
      if (form.errorMode === "asset") {
        const asset = form.errorAssetName.trim()
        if (!asset) return { error: "请填写自定义错误资源名称" }
        if (!/^[A-Za-z0-9_]+$/.test(asset)) {
          return { error: "资源名称只能包含字母、数字与下划线" }
        }
        params.asset_name = asset
        params.content_type = form.errorContentType
      } else {
        const content = form.errorContent
        if (!content.trim()) return { error: "请填写响应内容" }
        if (content.length > 10 * 1024) return { error: "响应内容超过 10 KB 上限" }
        params.content = content
        params.content_type = form.errorContentType
      }
      const statusRaw = form.errorStatus.trim()
      if (statusRaw) {
        const status = parsePositiveInt(statusRaw)
        if (status == null || status < 400 || status > 999) {
          return { error: "响应状态码需在 400–999 之间" }
        }
        params.status_code = status
      }
      return { params }
    }
    default:
      return { params: undefined }
  }
}
