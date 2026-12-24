import { mapAuthError, cfRequest, getConfig, pickList } from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface D1Database {
  uuid: string
  name: string
  version?: string
  created_at?: string
  file_size?: number
  num_tables?: number
}

function mapD1AuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare D1 权限。" +
      "请在 API Token 中添加 Account → D1：读取 / 编辑。",
  )
}

export async function getCachedD1Databases(): Promise<D1Database[] | null> {
  return getCachedResourceList<D1Database>("d1")
}

export async function listD1Databases(options?: { force?: boolean }): Promise<D1Database[]> {
  return fetchCachedResourceList<D1Database>(
    "d1",
    async () => {
      const cfg = await getConfig()
      try {
        const res = await cfRequest<any>("GET", `/accounts/${cfg.accountId}/d1/database`)
        return pickList<D1Database>(res)
      } catch (e) {
        mapD1AuthError(e)
      }
    },
    options,
  )
}

export async function createD1Database(name: string): Promise<D1Database> {
  const cfg = await getConfig()
  try {
    const created = await cfRequest<D1Database>("POST", `/accounts/${cfg.accountId}/d1/database`, {
      name,
    })
    invalidateResourceCache("d1")
    return created
  } catch (e) {
    mapD1AuthError(e)
  }
}

export async function deleteD1Database(uuid: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/d1/database/${encodeURIComponent(uuid)}`
    )
    invalidateResourceCache("d1")
  } catch (e) {
    mapD1AuthError(e)
  }
}

export async function getD1Database(uuid: string): Promise<D1Database> {
  const cfg = await getConfig()
  try {
    return await cfRequest<D1Database>(
      "GET",
      `/accounts/${cfg.accountId}/d1/database/${encodeURIComponent(uuid)}`
    )
  } catch (e) {
    mapD1AuthError(e)
  }
}

export interface D1QueryMeta {
  duration?: number
  rows_read?: number
  rows_written?: number
  changes?: number
  last_row_id?: number
  changed_db?: boolean
  size_after?: number
}

export interface D1QueryResult {
  results: Record<string, any>[]
  success?: boolean
  meta?: D1QueryMeta
}

export async function queryD1(
  databaseId: string,
  sql: string,
  params?: any[]
): Promise<D1QueryResult[]> {
  const cfg = await getConfig()
  const body: Record<string, any> = { sql }
  if (params && params.length > 0) body.params = params

  let res: any
  try {
    res = await cfRequest<any>(
      "POST",
      `/accounts/${cfg.accountId}/d1/database/${encodeURIComponent(databaseId)}/query`,
      body
    )
  } catch (e) {
    mapD1AuthError(e)
  }

  if (Array.isArray(res)) {
    return res.map(normalizeD1QueryResult)
  }
  if (res && typeof res === "object") {
    return [normalizeD1QueryResult(res)]
  }
  return []
}

function normalizeD1QueryResult(raw: any): D1QueryResult {
  if (!raw || typeof raw !== "object") {
    return { results: [], success: true }
  }
  const results = Array.isArray(raw.results)
    ? raw.results
    : Array.isArray(raw.result)
    ? raw.result
    : []
  return {
    results,
    success: raw.success !== false,
    meta: raw.meta,
  }
}

export interface D1TableInfo {
  name: string
  type: string
  sql?: string | null
}

export async function listD1Tables(databaseId: string): Promise<D1TableInfo[]> {
  const batches = await queryD1(
    databaseId,
    "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type, name;"
  )
  const rows = batches[0]?.results ?? []
  return rows.map((r: any) => ({
    name: String(r.name ?? ""),
    type: String(r.type ?? "table"),
    sql: r.sql != null ? String(r.sql) : null,
  })).filter(t => t.name)
}
