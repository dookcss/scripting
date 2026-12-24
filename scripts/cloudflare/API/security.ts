import { analyticsSince, graphqlRequest, zoneNode } from "./graphql"

export type SecurityEventAction =
  | "block" | "challenge" | "jschallenge" | "managedchallenge" | "log"
  | "allow" | "connectionclose" | "simulate" | "bypass" | string

export interface SecurityEvent {
  datetime: string
  action: SecurityEventAction
  source: string
  clientIP: string
  clientAsn: string
  clientCountryName: string
  clientRequestPath: string
  clientRequestHTTPHost: string
  ruleId: string
  rayName: string
  description: string
  userAgent: string
}

const EVENT_QUERY = `
  query SecurityEvents($zoneTag: string!, $since: Time!, $limit: Int!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        firewallEventsAdaptive(
          filter: { datetime_geq: $since }
          limit: $limit
          orderBy: [datetime_DESC]
        ) {
          action
          clientIP
          clientAsn
          clientCountryName
          clientRequestPath
          clientRequestHTTPHost
          datetime
          description
          rayName
          ruleId
          source
          userAgent
        }
      }
    }
  }
`

export async function listSecurityEvents(
  zoneId: string,
  hours = 24,
  limit = 60,
): Promise<SecurityEvent[]> {
  const since = analyticsSince(hours)
  const data = await graphqlRequest<any>(EVENT_QUERY, {
    zoneTag: zoneId,
    since,
    limit: Math.min(Math.max(limit, 1), 100),
  })
  const rows = zoneNode(data)?.firewallEventsAdaptive ?? []
  if (!Array.isArray(rows)) return []

  return rows.map((r: any): SecurityEvent => ({
    datetime: String(r?.datetime ?? ""),
    action: String(r?.action ?? ""),
    source: String(r?.source ?? ""),
    clientIP: String(r?.clientIP ?? ""),
    clientAsn: String(r?.clientAsn ?? ""),
    clientCountryName: String(r?.clientCountryName ?? ""),
    clientRequestPath: String(r?.clientRequestPath ?? ""),
    clientRequestHTTPHost: String(r?.clientRequestHTTPHost ?? ""),
    ruleId: String(r?.ruleId ?? ""),
    rayName: String(r?.rayName ?? ""),
    description: String(r?.description ?? ""),
    userAgent: String(r?.userAgent ?? ""),
  }))
}

const ACTION_LABELS: Record<string, string> = {
  block: "拦截",
  challenge: "质询",
  jschallenge: "JS 质询",
  managedchallenge: "托管质询",
  log: "仅记录",
  allow: "放行",
  bypass: "跳过",
  connectionclose: "断开连接",
  simulate: "模拟",
}

const SOURCE_LABELS: Record<string, string> = {
  firewallManaged: "托管规则",
  firewallCustom: "自定义规则",
  firewallRules: "WAF 规则",
  rateLimit: "限速规则",
  bic: "浏览器完整性",
  hot: "防盗链",
  uablock: "UA 封禁",
  waf: "WAF",
  firewallMachineLearning: "机器学习",
  securityLevel: "安全级别",
  country: "国家封禁",
  l7ddos: "七层 DDoS",
}

export function securityActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action ?? "未知"
}

export function securitySourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source ?? "未知来源"
}

export function isBlockingAction(action: string): boolean {
  return action === "block" || action === "connectionclose"
}

export function isChallengeAction(action: string): boolean {
  return action === "challenge" || action === "jschallenge" || action === "managedchallenge"
}
