import { fetch } from "scripting"
import { BASE, CFError, getConfig, safeJson } from "./client"

const GRAPHQL_TIMEOUT_SECONDS = 30

const MAX_ANALYTICS_SPAN_SECONDS = 30 * 24 * 3600
const SPAN_SAFETY_MARGIN_SECONDS = 10 * 60

export function analyticsSince(hours: number): string {
  const requested = Math.max(1, hours) * 3600
  const capped = Math.min(requested, MAX_ANALYTICS_SPAN_SECONDS - SPAN_SAFETY_MARGIN_SECONDS)
  return new Date(Date.now() - capped * 1000).toISOString()
}

const ERROR_HINTS: Array<{ match: RegExp; text: string }> = [
  {
    match: /cannot request a time range wider than/i,
    text: "查询时间范围超出该数据集的 30 天上限",
  },
  {
    match: /limit: not a number/i,
    text: "聚合查询参数不合法",
  },
]

export function isGraphqlAuthzError(errors: any[] | null | undefined): boolean {
  if (!Array.isArray(errors)) return false
  return errors.some(e => {
    if (e?.extensions?.code === "authz") return true
    const msg = String(e?.message ?? "").toLowerCase()
    return msg.includes("permission") || msg.includes("not authorized")
  })
}

export function graphqlErrorText(errors: any[] | null | undefined, fallback: string): string {
  if (!Array.isArray(errors) || errors.length === 0) return fallback
  const messages = errors.map(e => String(e?.message ?? "")).filter(Boolean)
  if (messages.length === 0) return fallback
  const joined = messages.join("; ")
  const hint = ERROR_HINTS.find(h => h.match.test(joined))
  return hint ? hint.text : joined
}

export async function graphqlRequest<T = any>(
  query: string,
  variables: Record<string, any>,
): Promise<T> {
  const cfg = await getConfig()

  let resp
  try {
    resp = await fetch(`${BASE}/graphql`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      timeout: GRAPHQL_TIMEOUT_SECONDS,
    })
  } catch (e) {
    throw new CFError(
      `分析数据请求失败：${e instanceof Error ? e.message : String(e)}`,
      -1,
      [],
    )
  }

  const json = await safeJson(resp)

  if (json?.errors?.length) {
    throw new CFError(
      graphqlErrorText(json.errors, "GraphQL 查询失败"),
      resp.status,
      json.errors,
    )
  }
  if (resp.status < 200 || resp.status >= 300) {
    throw new CFError(`分析数据请求失败 (HTTP ${resp.status})`, resp.status, [])
  }
  return json?.data as T
}

export function zoneNode(data: any): any {
  return data?.viewer?.zones?.[0] ?? null
}
