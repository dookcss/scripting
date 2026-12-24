import { fetch } from "scripting"
import {
  BASE, CFError, cfRequest, getConfig, mapAuthError, safeJson,
} from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface KVNamespace {
  id: string
  title: string
  supports_url_encoding: boolean
}

function mapKVAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare Workers KV 权限。" +
      "请在 API Token 中添加 Account → Workers KV Storage：读取 / 编辑。",
  )
}

export async function getCachedKVNamespaces(): Promise<KVNamespace[] | null> {
  return getCachedResourceList<KVNamespace>("kvs")
}

export async function listKVNamespaces(options?: { force?: boolean }): Promise<KVNamespace[]> {
  return fetchCachedResourceList<KVNamespace>(
    "kvs",
    async () => {
      const cfg = await getConfig()
      try {
        return await cfRequest<KVNamespace[]>(
          "GET",
          `/accounts/${cfg.accountId}/storage/kv/namespaces`
        )
      } catch (e) {
        mapKVAuthError(e)
      }
    },
    options,
  )
}

export async function createKVNamespace(title: string): Promise<KVNamespace> {
  const cfg = await getConfig()
  try {
    const created = await cfRequest<KVNamespace>(
      "POST",
      `/accounts/${cfg.accountId}/storage/kv/namespaces`,
      {
        title,
        supports_url_encoding: true,
      }
    )
    invalidateResourceCache("kvs")
    return created
  } catch (e) {
    mapKVAuthError(e)
  }
}

export async function deleteKVNamespace(id: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/storage/kv/namespaces/${encodeURIComponent(id)}`
    )
    invalidateResourceCache("kvs")
  } catch (e) {
    mapKVAuthError(e)
  }
}

export interface KVKey {
  name: string
  expiration?: number
  metadata?: Record<string, any>
}

export interface ListKVKeysResult {
  keys: KVKey[]
  cursor?: string
  list_complete?: boolean
}

export async function listKVKeys(
  namespaceId: string,
  options: { prefix?: string; cursor?: string; limit?: number } = {}
): Promise<ListKVKeysResult> {
  const cfg = await getConfig()
  const params: string[] = []
  params.push(`limit=${options.limit ?? 100}`)
  if (options.prefix) params.push(`prefix=${encodeURIComponent(options.prefix)}`)
  if (options.cursor) params.push(`cursor=${encodeURIComponent(options.cursor)}`)

  const path =
    `/accounts/${cfg.accountId}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/keys` +
    `?${params.join("&")}`

  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.apiToken}`,
  }

  let json: any
  try {
    const resp = await fetch(BASE + path, { method: "GET", headers })
    json = await safeJson(resp)
    if (json && typeof json === "object" && "success" in json && !json.success) {
      const msgs = json.errors?.map((e: any) => e.message).join("; ") ?? "未知错误"
      throw new CFError(msgs, resp.status, json.errors ?? [])
    }
    if (resp.status < 200 || resp.status >= 300) {
      throw new CFError(`HTTP ${resp.status}`, resp.status, json?.errors ?? [])
    }
  } catch (e) {
    mapKVAuthError(e)
  }

  const keys: KVKey[] = Array.isArray(json?.result)
    ? json.result
    : Array.isArray(json?.result?.keys)
    ? json.result.keys
    : []

  const cursor =
    json?.result_info?.cursor ??
    json?.result?.cursor ??
    (typeof json?.result_info?.cursors?.after === "string"
      ? json.result_info.cursors.after
      : undefined)

  const list_complete =
    json?.result_info?.list_complete ??
    json?.result?.list_complete ??
    (!cursor || keys.length === 0)

  return { keys, cursor, list_complete }
}

export async function getKVValue(
  namespaceId: string,
  key: string
): Promise<string | null> {
  const cfg = await getConfig()
  const path =
    `/accounts/${cfg.accountId}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}` +
    `/values/${encodeURIComponent(key)}`
  const resp = await fetch(BASE + path, {
    method: "GET",
    headers: { Authorization: `Bearer ${cfg.apiToken}` },
  })
  if (resp.status === 404) return null
  const text = await resp.text()
  try {
    if (resp.status < 200 || resp.status >= 300) {
      try {
        const j = JSON.parse(text)
        if (j?.errors?.length) {
          throw new CFError(
            j.errors.map((e: any) => e.message).join("; "),
            resp.status,
            j.errors
          )
        }
      } catch (e) {
        if (e instanceof CFError) throw e
      }
      throw new CFError(text || `HTTP ${resp.status}`, resp.status, [])
    }
  } catch (e) {
    mapKVAuthError(e)
  }
  return text
}

export async function putKVValue(
  namespaceId: string,
  key: string,
  value: string,
  options?: { expiration_ttl?: number; expiration?: number }
): Promise<void> {
  const cfg = await getConfig()
  const qs: string[] = []
  if (options?.expiration_ttl != null) qs.push(`expiration_ttl=${options.expiration_ttl}`)
  if (options?.expiration != null) qs.push(`expiration=${options.expiration}`)
  let path =
    `/accounts/${cfg.accountId}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}` +
    `/values/${encodeURIComponent(key)}`
  if (qs.length) path += `?${qs.join("&")}`

  const resp = await fetch(BASE + path, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: value,
  })
  const text = await resp.text()
  let failure: CFError
  try {
    if (resp.status >= 200 && resp.status < 300) {
      if (!text.trim()) return
      let json: any
      try {
        json = JSON.parse(text)
      } catch {

        return
      }
      if (json && json.success === false) {
        throw new CFError(
          json.errors?.map((e: any) => e.message).join("; ") ?? "写入失败",
          resp.status,
          json.errors ?? []
        )
      }
      return
    }
    const json = JSON.parse(text)
    throw new CFError(
      json.errors?.map((e: any) => e.message).join("; ") ?? `HTTP ${resp.status}`,
      resp.status,
      json.errors ?? []
    )
  } catch (e) {
    failure = e instanceof CFError
      ? e
      : new CFError(text || `HTTP ${resp.status}`, resp.status, [])
  }
  mapKVAuthError(failure)
}

export async function deleteKVValue(
  namespaceId: string,
  key: string
): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}` +
        `/values/${encodeURIComponent(key)}`
    )
  } catch (e) {
    mapKVAuthError(e)
  }
}
