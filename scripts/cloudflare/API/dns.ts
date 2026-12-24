import { cfRequest, mapAuthError } from "./client"
import { requireZoneId } from "./zones"

export type DNSRecordType =
  | "A"
  | "AAAA"
  | "CNAME"
  | "TXT"
  | "MX"
  | "NS"
  | "SRV"
  | "CAA"
  | "PTR"
  | "HTTPS"
  | "SVCB"

export interface DNSRecord {
  id: string
  zone_id: string
  zone_name?: string
  name: string
  type: DNSRecordType | string
  content: string
  proxiable?: boolean
  proxied?: boolean
  ttl: number
  priority?: number
  locked?: boolean
  comment?: string | null
  tags?: string[]
  created_on?: string
  modified_on?: string
  data?: Record<string, any>
}

export interface DNSRecordInput {
  type: DNSRecordType | string
  name: string
  content: string
  ttl?: number
  proxied?: boolean
  priority?: number
  comment?: string
}

export interface ListDNSRecordsOptions {
  type?: string
  name?: string
  content?: string
  search?: string
  page?: number
  per_page?: number
}

function mapDNSAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少「区域 → DNS」权限。" +
      "请到 Cloudflare 编辑 API Token，在「区域资源」下添加 DNS:读取 / DNS:编辑" +
      "（注意：账户级「DNS 视图 / DNS 设置」不能替代区域 DNS 记录权限），" +
      "保存后若已滚动过 Token 请同步更新 App 内凭证。",
  )
}

export async function listDNSRecords(
  zoneId?: string,
  options: ListDNSRecordsOptions = {}
): Promise<DNSRecord[]> {
  const zid = zoneId ?? (await requireZoneId())
  const params: string[] = []
  params.push(`per_page=${options.per_page ?? 100}`)
  if (options.page) params.push(`page=${options.page}`)
  if (options.type) params.push(`type=${encodeURIComponent(options.type)}`)
  if (options.name) params.push(`name=${encodeURIComponent(options.name)}`)
  if (options.content) params.push(`content=${encodeURIComponent(options.content)}`)
  if (options.search) params.push(`search=${encodeURIComponent(options.search)}`)
  try {
    return await cfRequest<DNSRecord[]>(
      "GET",
      `/zones/${zid}/dns_records?${params.join("&")}`
    )
  } catch (e) {
    mapDNSAuthError(e)
  }
}

export async function getDNSRecord(
  recordId: string,
  zoneId?: string
): Promise<DNSRecord> {
  const zid = zoneId ?? (await requireZoneId())
  try {
    return await cfRequest<DNSRecord>(
      "GET",
      `/zones/${zid}/dns_records/${encodeURIComponent(recordId)}`
    )
  } catch (e) {
    mapDNSAuthError(e)
  }
}

export async function createDNSRecord(
  input: DNSRecordInput,
  zoneId?: string
): Promise<DNSRecord> {
  const zid = zoneId ?? (await requireZoneId())
  const body: Record<string, any> = {
    type: input.type,
    name: input.name,
    content: input.content,
    ttl: input.ttl ?? 1,
  }
  if (input.proxied !== undefined) body.proxied = input.proxied
  if (input.priority !== undefined) body.priority = input.priority
  if (input.comment) body.comment = input.comment
  try {
    return await cfRequest<DNSRecord>("POST", `/zones/${zid}/dns_records`, body)
  } catch (e) {
    mapDNSAuthError(e)
  }
}

export async function updateDNSRecord(
  recordId: string,
  input: DNSRecordInput,
  zoneId?: string
): Promise<DNSRecord> {
  const zid = zoneId ?? (await requireZoneId())
  const body: Record<string, any> = {
    type: input.type,
    name: input.name,
    content: input.content,
    ttl: input.ttl ?? 1,
  }
  if (input.proxied !== undefined) body.proxied = input.proxied
  if (input.priority !== undefined) body.priority = input.priority
  if (input.comment !== undefined) body.comment = input.comment
  try {
    return await cfRequest<DNSRecord>(
      "PUT",
      `/zones/${zid}/dns_records/${encodeURIComponent(recordId)}`,
      body
    )
  } catch (e) {
    mapDNSAuthError(e)
  }
}

export async function deleteDNSRecord(
  recordId: string,
  zoneId?: string
): Promise<void> {
  const zid = zoneId ?? (await requireZoneId())
  try {
    await cfRequest(
      "DELETE",
      `/zones/${zid}/dns_records/${encodeURIComponent(recordId)}`
    )
  } catch (e) {
    mapDNSAuthError(e)
  }
}

