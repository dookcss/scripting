import type { RuleKind } from "../API"
import { createExpressionBuilder, type ExpressionBuilder, type FieldDef } from "./expressionBuilder"

const REQUEST_FIELDS: FieldDef[] = [
  { tag: "path", label: "URI 路径", cf: "http.request.uri.path", kind: "string", placeholder: "/blog" },
  { tag: "host", label: "主机名", cf: "http.host", kind: "string", placeholder: "example.com" },
  { tag: "full_uri", label: "完整 URL", cf: "http.request.full_uri", kind: "string", placeholder: "https://…" },
  { tag: "query", label: "查询字符串", cf: "http.request.uri.query", kind: "string", placeholder: "id=1" },
  { tag: "uri", label: "路径含查询", cf: "http.request.uri", kind: "string", placeholder: "/blog?id=1" },
  { tag: "method", label: "请求方法", cf: "http.request.method", kind: "string", placeholder: "GET / POST" },
  { tag: "ua", label: "User-Agent", cf: "http.user_agent", kind: "string", placeholder: "Mozilla/5.0…" },
  { tag: "referer", label: "Referer", cf: "http.referer", kind: "string", placeholder: "https://…" },
  { tag: "cookie", label: "Cookie", cf: "http.cookie", kind: "string", placeholder: "session=…" },
  { tag: "ip", label: "来源 IP", cf: "ip.src", kind: "ip", placeholder: "203.0.113.10" },
  { tag: "country", label: "来源国家", cf: "ip.src.country", kind: "country", placeholder: "CN / US" },
  { tag: "asn", label: "ASN", cf: "ip.src.asnum", kind: "number", placeholder: "13335" },
  { tag: "ssl", label: "使用 HTTPS", cf: "ssl", kind: "number", placeholder: "1 = 是，0 = 否" },
]

const RESPONSE_FIELDS: FieldDef[] = [
  {
    tag: "status",
    label: "响应状态码",
    cf: "http.response.code",
    kind: "number",
    placeholder: "500",
  },
  {
    tag: "content_type",
    label: "响应内容类型",
    cf: "http.response.content_type",
    kind: "string",
    placeholder: "text/html",
  },
  {
    tag: "cf_error",
    label: "Cloudflare 错误码",
    cf: "cf.response.1xxx_code",
    kind: "number",
    placeholder: "1020",
  },
]

function isResponsePhase(kind: RuleKind): boolean {
  return kind === "response_header" || kind === "compression" || kind === "custom_error"
}

const builderCache = new Map<RuleKind, ExpressionBuilder>()

export function expressionBuilderFor(kind: RuleKind): ExpressionBuilder {
  const cached = builderCache.get(kind)
  if (cached) return cached
  const fields = isResponsePhase(kind)
    ? [...RESPONSE_FIELDS, ...REQUEST_FIELDS]
    : REQUEST_FIELDS
  const builder = createExpressionBuilder(fields, isResponsePhase(kind) ? "status" : "path")
  builderCache.set(kind, builder)
  return builder
}
