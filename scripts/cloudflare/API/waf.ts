import { CFError, cfRequest, mapAuthError } from "./client"
import { requireZoneId } from "./zones"

 const WAF_CUSTOM_PHASE = "http_request_firewall_custom"

export type WAFRuleAction =
  | "block"
  | "challenge"
  | "js_challenge"
  | "managed_challenge"
  | "skip"
  | "log"
  | "allow"
  | string

export interface WAFRule {
  id: string
  version?: string
  action: WAFRuleAction
  expression: string
  description?: string
  enabled?: boolean
  last_updated?: string
  ref?: string
  action_parameters?: Record<string, any>
  logging?: { enabled?: boolean }
}

export interface WAFRuleset {
  id: string
  name?: string
  description?: string
  kind?: string
  version?: string
  last_updated?: string
  phase?: string
  rules?: WAFRule[]
}

export interface WAFRuleInput {
  description?: string
  expression: string
  action: WAFRuleAction
  enabled?: boolean
  action_parameters?: Record<string, any>
}

function mapWAFAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少「区域 → Firewall Services / WAF」或 Zone WAF 相关权限。" +
      "请到 Cloudflare 编辑 API Token，在「区域资源」下添加 Zone WAF / Firewall Services：编辑，" +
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

 async function getWAFCustomRuleset(zoneId?: string): Promise<WAFRuleset | null> {
  const zid = zoneId ?? (await requireZoneId())
  try {
    return await cfRequest<WAFRuleset>(
      "GET",
      `/zones/${zid}/rulesets/phases/${WAF_CUSTOM_PHASE}/entrypoint`
    )
  } catch (e) {
    if (isNotFoundError(e)) return null
    mapWAFAuthError(e)
  }
}

export async function listWAFCustomRules(zoneId?: string): Promise<{
  ruleset: WAFRuleset | null
  rules: WAFRule[]
}> {
  const ruleset = await getWAFCustomRuleset(zoneId)
  const rules = Array.isArray(ruleset?.rules) ? ruleset!.rules! : []
  return { ruleset, rules }
}

 async function ensureWAFCustomRuleset(zoneId?: string): Promise<WAFRuleset> {
  const zid = zoneId ?? (await requireZoneId())
  const existing = await getWAFCustomRuleset(zid)
  if (existing?.id) return existing
  try {
    return await cfRequest<WAFRuleset>("POST", `/zones/${zid}/rulesets`, {
      name: "Zone WAF Custom Rules",
      description: "Managed by Cloudflare Script",
      kind: "zone",
      phase: WAF_CUSTOM_PHASE,
      rules: [],
    })
  } catch (e) {
    const again = await getWAFCustomRuleset(zid)
    if (again?.id) return again
    mapWAFAuthError(e)
  }
}

export async function createWAFCustomRule(
  input: WAFRuleInput,
  zoneId?: string
): Promise<WAFRuleset> {
  const zid = zoneId ?? (await requireZoneId())
  const ruleset = await ensureWAFCustomRuleset(zid)
  const body: Record<string, any> = {
    expression: input.expression,
    action: input.action,
    enabled: input.enabled !== false,
  }
  if (input.description != null && input.description !== "") {
    body.description = input.description
  }
  if (input.action_parameters) body.action_parameters = input.action_parameters

  try {
    return await cfRequest<WAFRuleset>(
      "POST",
      `/zones/${zid}/rulesets/${encodeURIComponent(ruleset.id)}/rules`,
      body
    )
  } catch (e) {
    mapWAFAuthError(e)
  }
}

export async function updateWAFCustomRule(
  rulesetId: string,
  ruleId: string,
  input: WAFRuleInput,
  zoneId?: string
): Promise<WAFRuleset> {
  const zid = zoneId ?? (await requireZoneId())
  const body: Record<string, any> = {
    expression: input.expression,
    action: input.action,
    enabled: input.enabled !== false,
  }
  if (input.description != null) body.description = input.description
  if (input.action_parameters) body.action_parameters = input.action_parameters

  try {
    return await cfRequest<WAFRuleset>(
      "PATCH",
      `/zones/${zid}/rulesets/${encodeURIComponent(rulesetId)}/rules/${encodeURIComponent(ruleId)}`,
      body
    )
  } catch (e) {
    mapWAFAuthError(e)
  }
}

export async function deleteWAFCustomRule(
  rulesetId: string,
  ruleId: string,
  zoneId?: string
): Promise<void> {
  const zid = zoneId ?? (await requireZoneId())
  try {
    await cfRequest(
      "DELETE",
      `/zones/${zid}/rulesets/${encodeURIComponent(rulesetId)}/rules/${encodeURIComponent(ruleId)}`
    )
  } catch (e) {
    mapWAFAuthError(e)
  }
}

