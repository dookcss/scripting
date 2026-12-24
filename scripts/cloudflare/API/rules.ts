import { CFError, cfRequest, mapAuthError } from "./client"
import { requireZoneId } from "./zones"

import {
  BRAND, DANGER, HUE_INDIGO, HUE_PURPLE, HUE_SKY, HUE_TEAL, INFO, SUCCESS,
} from "../core/theme"

export type RuleKind =
  | "redirect"
  | "url_rewrite"
  | "origin"
  | "config"
  | "request_header"
  | "response_header"
  | "compression"
  | "custom_error"

export interface RuleKindDef {
  kind: RuleKind

  title: string

  subtitle: string

  phase: string

  action: string

  rulesetName: string

  icon: string

  color: any

  permission: string

  planNote?: string
}

export const RULE_KIND_DEFS: RuleKindDef[] = [
  {
    kind: "redirect",
    title: "单一重定向",
    subtitle: "按条件把访客跳转到目标 URL",
    phase: "http_request_dynamic_redirect",
    action: "redirect",
    rulesetName: "Zone Single Redirects",
    icon: "arrow.uturn.right.circle.fill",
    color: INFO,
    permission: "动态 URL 重定向（Dynamic URL Redirects）",
  },
  {
    kind: "url_rewrite",
    title: "URL 重写",
    subtitle: "改写回源的路径与查询字符串",
    phase: "http_request_transform",
    action: "rewrite",
    rulesetName: "Zone URL Rewrite Rules",
    icon: "arrow.triangle.swap",
    color: HUE_PURPLE,
    permission: "转换规则（Transform Rules）",
  },
  {
    kind: "origin",
    title: "源规则",
    subtitle: "覆盖回源主机、端口与 SNI",
    phase: "http_request_origin",
    action: "route",
    rulesetName: "Zone Origin Rules",
    icon: "server.rack",
    color: BRAND,
    permission: "源规则（Origin Rules）",
    planNote: "主机 / Host 头 / SNI 覆写仅 Enterprise 套餐可用，其余套餐只能改端口。",
  },
  {
    kind: "config",
    title: "配置规则",
    subtitle: "对匹配请求单独调整 Cloudflare 设置",
    phase: "http_config_settings",
    action: "set_config",
    rulesetName: "Zone Configuration Rules",
    icon: "slider.horizontal.3",
    color: SUCCESS,
    permission: "配置规则（Config Settings）",
  },
  {
    kind: "request_header",
    title: "请求头改写",
    subtitle: "回源前设置或移除请求头",
    phase: "http_request_late_transform",
    action: "rewrite",
    rulesetName: "Zone Request Header Transform",
    icon: "arrow.up.doc.fill",
    color: HUE_SKY,
    permission: "转换规则（Transform Rules）",
  },
  {
    kind: "response_header",
    title: "响应头改写",
    subtitle: "回给访客前设置或移除响应头",
    phase: "http_response_headers_transform",
    action: "rewrite",
    rulesetName: "Zone Response Header Transform",
    icon: "arrow.down.doc.fill",
    color: HUE_INDIGO,
    permission: "转换规则（Transform Rules）",
  },
  {
    kind: "compression",
    title: "压缩规则",
    subtitle: "指定响应使用的压缩算法与顺序",
    phase: "http_response_compression",
    action: "compress_response",
    rulesetName: "Zone Compression Rules",
    icon: "archivebox.fill",
    color: HUE_TEAL,
    permission: "响应压缩（Response Compression）",
  },
  {
    kind: "custom_error",
    title: "自定义错误",
    subtitle: "为错误响应返回自定义内容",
    phase: "http_custom_errors",
    action: "serve_error",
    rulesetName: "Zone Custom Errors",
    icon: "exclamationmark.triangle.fill",
    color: DANGER,
    permission: "自定义错误（Custom Errors）",
    planNote: "Free 套餐不可用，需 Pro 及以上。",
  },
]

export function ruleKindDef(kind: RuleKind): RuleKindDef {
  const found = RULE_KIND_DEFS.find(d => d.kind === kind)
  if (!found) throw new CFError(`未知规则类型：${kind}`, 0, [])
  return found
}

export interface EngineRule {
  id: string
  version?: string
  action: string
  expression: string
  description?: string
  enabled?: boolean
  ref?: string
  last_updated?: string
  action_parameters?: Record<string, any>
  logging?: { enabled?: boolean }
}

export interface EngineRuleset {
  id: string
  name?: string
  description?: string
  kind?: string
  version?: string
  phase?: string
  last_updated?: string
  rules?: EngineRule[]
}

export interface EngineRuleInput {
  expression: string
  description?: string
  enabled?: boolean
  action_parameters?: Record<string, any>
}

export interface RuleGroup {
  kind: RuleKind
  rulesetId: string | null
  rules: EngineRule[]

  error?: string
}

function mapRulesAuthError(def: RuleKindDef, e: unknown): never {

  mapAuthError(
    e,
    `当前 Token 缺少「区域 → ${def.permission}」权限。` +
      `请到 Cloudflare 编辑 API Token，在「区域资源」下为该域名添加 ${def.permission}：编辑，` +
      "并确保有 Zone：读取。",
  )
}

function isNotFoundError(e: unknown): boolean {
  if (e instanceof CFError) {
    if (e.code === 404) return true
    const joined = [e.message, ...(e.errors ?? []).map((x: any) => String(x?.message ?? ""))].join(" ")
    return /not found|could not find|does not exist|404/i.test(joined)
  }
  return /not found|could not find|does not exist|404/i.test(String(e))
}

export function rulePermissionHint(kind: RuleKind): string {
  return ruleKindDef(kind).permission
}

 async function getRuleset(kind: RuleKind, zoneId?: string): Promise<EngineRuleset | null> {
  const def = ruleKindDef(kind)
  const zid = zoneId ?? (await requireZoneId())
  try {
    return await cfRequest<EngineRuleset>(
      "GET",
      `/zones/${zid}/rulesets/phases/${def.phase}/entrypoint`
    )
  } catch (e) {
    if (isNotFoundError(e)) return null
    mapRulesAuthError(def, e)
  }
}

export async function listRules(kind: RuleKind, zoneId?: string): Promise<RuleGroup> {
  const ruleset = await getRuleset(kind, zoneId)
  return {
    kind,
    rulesetId: ruleset?.id ?? null,
    rules: Array.isArray(ruleset?.rules) ? ruleset!.rules! : [],
  }
}

export async function listAllRuleGroups(zoneId?: string): Promise<RuleGroup[]> {
  const zid = zoneId ?? (await requireZoneId())
  return Promise.all(
    RULE_KIND_DEFS.map(async def => {
      try {
        return await listRules(def.kind, zid)
      } catch (e) {
        return {
          kind: def.kind,
          rulesetId: null,
          rules: [],
          error: e instanceof Error ? e.message : String(e),
        } as RuleGroup
      }
    })
  )
}

 async function ensureRuleset(kind: RuleKind, zoneId?: string): Promise<EngineRuleset> {
  const def = ruleKindDef(kind)
  const zid = zoneId ?? (await requireZoneId())
  const existing = await getRuleset(kind, zid)
  if (existing?.id) return existing
  try {
    return await cfRequest<EngineRuleset>("POST", `/zones/${zid}/rulesets`, {
      name: def.rulesetName,
      description: "Managed by Cloudflare Script",
      kind: "zone",
      phase: def.phase,
      rules: [],
    })
  } catch (e) {
    const again = await getRuleset(kind, zid)
    if (again?.id) return again
    mapRulesAuthError(def, e)
  }
}

function buildRuleBody(def: RuleKindDef, input: EngineRuleInput): Record<string, any> {
  const body: Record<string, any> = {
    action: def.action,
    expression: input.expression,
    enabled: input.enabled !== false,
  }
  if (input.description != null && input.description !== "") {
    body.description = input.description
  }
  if (input.action_parameters) body.action_parameters = input.action_parameters
  return body
}

export async function createRule(
  kind: RuleKind,
  input: EngineRuleInput,
  zoneId?: string
): Promise<EngineRuleset> {
  const def = ruleKindDef(kind)
  const zid = zoneId ?? (await requireZoneId())
  const ruleset = await ensureRuleset(kind, zid)
  try {
    return await cfRequest<EngineRuleset>(
      "POST",
      `/zones/${zid}/rulesets/${encodeURIComponent(ruleset.id)}/rules`,
      buildRuleBody(def, input)
    )
  } catch (e) {
    mapRulesAuthError(def, e)
  }
}

export async function updateRule(
  kind: RuleKind,
  rulesetId: string,
  ruleId: string,
  input: EngineRuleInput,
  zoneId?: string
): Promise<EngineRuleset> {
  const def = ruleKindDef(kind)
  const zid = zoneId ?? (await requireZoneId())
  try {
    return await cfRequest<EngineRuleset>(
      "PATCH",
      `/zones/${zid}/rulesets/${encodeURIComponent(rulesetId)}/rules/${encodeURIComponent(ruleId)}`,
      buildRuleBody(def, input)
    )
  } catch (e) {
    mapRulesAuthError(def, e)
  }
}

export async function deleteRule(
  kind: RuleKind,
  rulesetId: string,
  ruleId: string,
  zoneId?: string
): Promise<void> {
  const def = ruleKindDef(kind)
  const zid = zoneId ?? (await requireZoneId())
  try {
    await cfRequest(
      "DELETE",
      `/zones/${zid}/rulesets/${encodeURIComponent(rulesetId)}/rules/${encodeURIComponent(ruleId)}`
    )
  } catch (e) {
    mapRulesAuthError(def, e)
  }
}

export async function setRuleEnabled(
  kind: RuleKind,
  rulesetId: string,
  rule: EngineRule,
  enabled: boolean,
  zoneId?: string
): Promise<EngineRuleset> {
  return updateRule(
    kind,
    rulesetId,
    rule.id,
    {
      expression: rule.expression,
      description: rule.description,
      enabled,
      action_parameters: rule.action_parameters,
    },
    zoneId
  )
}

export const REDIRECT_STATUS_CODES: Array<{ code: number; label: string }> = [
  { code: 301, label: "301 永久重定向" },
  { code: 302, label: "302 临时重定向" },
  { code: 307, label: "307 临时（保留方法）" },
  { code: 308, label: "308 永久（保留方法）" },
]

export const COMPRESSION_ALGORITHMS: Array<{ name: string; label: string; terminal: boolean }> = [
  { name: "brotli", label: "Brotli", terminal: false },
  { name: "gzip", label: "Gzip", terminal: false },
  { name: "zstd", label: "Zstandard", terminal: false },
  { name: "auto", label: "Auto 自动协商", terminal: true },
  { name: "default", label: "Default 默认行为", terminal: true },
  { name: "none", label: "None 不压缩", terminal: true },
]

export const CUSTOM_ERROR_CONTENT_TYPES: Array<{ value: string; label: string }> = [
  { value: "text/html", label: "HTML" },
  { value: "application/json", label: "JSON" },
  { value: "text/plain", label: "纯文本" },
  { value: "text/xml", label: "XML" },
]

export type HeaderOperation = "set" | "add" | "remove"

export function headerOperations(kind: RuleKind): Array<{ value: HeaderOperation; label: string }> {
  const base: Array<{ value: HeaderOperation; label: string }> = [
    { value: "set", label: "设置（覆盖同名）" },
  ]
  if (kind === "response_header") {
    base.push({ value: "add", label: "追加（保留同名）" })
  }
  base.push({ value: "remove", label: "移除" })
  return base
}

export type ConfigSettingType = "boolean" | "enum"

export interface ConfigSettingDef {

  key: string
  label: string
  hint: string
  type: ConfigSettingType

  options?: Array<{ value: string; label: string }>
}

export const CONFIG_SETTING_DEFS: ConfigSettingDef[] = [
  {
    key: "automatic_https_rewrites",
    label: "自动 HTTPS 重写",
    hint: "把页面内 http 资源链接改写为 https",
    type: "boolean",
  },
  { key: "bic", label: "浏览器完整性检查", hint: "拦截常被滥用的异常请求头", type: "boolean" },
  { key: "disable_rum", label: "关闭 Web Analytics", hint: "对匹配请求停用 RUM 统计", type: "boolean" },
  { key: "disable_zaraz", label: "关闭 Zaraz", hint: "对匹配请求停用第三方工具注入", type: "boolean" },
  { key: "email_obfuscation", label: "邮箱地址混淆", hint: "对爬虫隐藏页面里的邮箱", type: "boolean" },
  { key: "fonts", label: "Cloudflare Fonts", hint: "由本站源站分发 Google Fonts", type: "boolean" },
  { key: "hotlink_protection", label: "防盗链", hint: "阻止其他站点直接引用你的图片", type: "boolean" },
  {
    key: "content_converter",
    label: "Markdown for Agents",
    hint: "按 Accept 头把 HTML 转成 Markdown",
    type: "boolean",
  },
  {
    key: "opportunistic_encryption",
    label: "机会性加密",
    hint: "允许浏览器用 TLS 通道访问 HTTP URI",
    type: "boolean",
  },
  { key: "rocket_loader", label: "Rocket Loader", hint: "延迟加载 JavaScript 优先渲染内容", type: "boolean" },
  {
    key: "security_level",
    label: "安全级别",
    hint: "under_attack 会对访客做额外校验",
    type: "enum",
    options: [
      { value: "off", label: "关闭" },
      { value: "essentially_off", label: "基本关闭" },
      { value: "under_attack", label: "我正受到攻击" },
    ],
  },
  {
    key: "polish",
    label: "Polish 图片优化",
    hint: "自动压缩站点图片",
    type: "enum",
    options: [
      { value: "off", label: "关闭" },
      { value: "lossless", label: "无损" },
      { value: "lossy", label: "有损" },
      { value: "webp", label: "WebP" },
    ],
  },
  {
    key: "ssl",
    label: "SSL/TLS 模式",
    hint: "Cloudflare 回源使用的加密模式",
    type: "enum",
    options: [
      { value: "off", label: "关闭" },
      { value: "flexible", label: "灵活" },
      { value: "full", label: "完全" },
      { value: "strict", label: "完全（严格）" },
      { value: "origin_pull", label: "Origin Pull" },
    ],
  },
  {
    key: "request_body_buffering",
    label: "请求体缓冲",
    hint: "设为 none 会削弱 WAF 检测能力",
    type: "enum",
    options: [
      { value: "standard", label: "标准（默认）" },
      { value: "full", label: "完整缓冲" },
      { value: "none", label: "不缓冲" },
    ],
  },
  {
    key: "response_body_buffering",
    label: "响应体缓冲",
    hint: "设为 none 会削弱内容检测能力",
    type: "enum",
    options: [
      { value: "standard", label: "标准（默认）" },
      { value: "none", label: "不缓冲" },
    ],
  },
]

function configSettingDef(key: string): ConfigSettingDef | undefined {
  return CONFIG_SETTING_DEFS.find(d => d.key === key)
}

function describeStaticOrExpr(node: any): string {
  if (!node || typeof node !== "object") return ""
  if (typeof node.value === "string") return node.value
  if (typeof node.expression === "string") return `ƒ ${node.expression}`
  return ""
}

export function describeRuleParams(kind: RuleKind, params?: Record<string, any>): string {
  if (!params) return ""
  switch (kind) {
    case "redirect": {
      const from = params.from_value ?? {}
      const target = describeStaticOrExpr(from.target_url)
      const code = typeof from.status_code === "number" ? from.status_code : 301
      const keep = from.preserve_query_string ? " · 保留查询串" : ""
      return target ? `${code} → ${target}${keep}` : `${code} 重定向`
    }
    case "url_rewrite": {
      const uri = params.uri ?? {}
      const bits: string[] = []
      const p = describeStaticOrExpr(uri.path)
      const q = describeStaticOrExpr(uri.query)
      if (p) bits.push(`路径 ${p}`)
      if (q) bits.push(`查询 ${q}`)
      return bits.join(" · ")
    }
    case "origin": {
      const bits: string[] = []
      const origin = params.origin ?? {}
      if (typeof origin.host === "string" && origin.host) bits.push(`主机 ${origin.host}`)
      if (typeof origin.port === "number") bits.push(`端口 ${origin.port}`)
      if (typeof params.host_header === "string" && params.host_header) {
        bits.push(`Host 头 ${params.host_header}`)
      }
      const sni = describeStaticOrExpr(params.sni)
      if (sni) bits.push(`SNI ${sni}`)
      return bits.join(" · ")
    }
    case "config": {
      const bits: string[] = []
      for (const key of Object.keys(params)) {
        const def = configSettingDef(key)
        const raw = params[key]
        if (!def) {
          bits.push(`${key}=${String(raw)}`)
          continue
        }
        if (def.type === "boolean") {
          bits.push(`${def.label}：${raw ? "开" : "关"}`)
        } else {
          const label = def.options?.find(o => o.value === raw)?.label ?? String(raw)
          bits.push(`${def.label}：${label}`)
        }
      }
      return bits.join(" · ")
    }
    case "request_header":
    case "response_header": {
      const headers = params.headers ?? {}
      const bits = Object.keys(headers).map(name => {
        const h = headers[name] ?? {}
        if (h.operation === "remove") return `− ${name}`
        const sign = h.operation === "add" ? "+" : "="
        const val = describeStaticOrExpr(h)
        return `${sign} ${name}${val ? `: ${val}` : ""}`
      })
      return bits.join(" · ")
    }
    case "compression": {
      const list = Array.isArray(params.algorithms) ? params.algorithms : []
      const names = list
        .map((a: any) => COMPRESSION_ALGORITHMS.find(x => x.name === a?.name)?.label ?? a?.name)
        .filter(Boolean)
      return names.length ? names.join(" → ") : ""
    }
    case "custom_error": {
      const bits: string[] = []
      if (typeof params.status_code === "number") bits.push(`状态码 ${params.status_code}`)
      if (typeof params.asset_name === "string" && params.asset_name) {
        bits.push(`资源 ${params.asset_name}`)
      } else if (typeof params.content_type === "string") {
        const label =
          CUSTOM_ERROR_CONTENT_TYPES.find(c => c.value === params.content_type)?.label ??
          params.content_type
        bits.push(`内联 ${label}`)
      }
      return bits.join(" · ")
    }
    default:
      return ""
  }
}
