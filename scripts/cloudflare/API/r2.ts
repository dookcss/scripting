import { fetch } from "scripting"
import {
  BASE, CFError, cfRequest, getConfig, mapAuthError, pickList, safeJson,
} from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface R2Bucket {
  name: string
  creation_date?: string
  location?: string
  storage_class?: string
}

function mapR2AuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare R2 权限。" +
      "请在 API Token 中添加 Account → Workers R2 Storage：读取 / 编辑（只读浏览只需读取）。",
  )
}

export async function getCachedR2Buckets(): Promise<R2Bucket[] | null> {
  return getCachedResourceList<R2Bucket>("r2")
}

export async function listR2Buckets(options?: { force?: boolean }): Promise<R2Bucket[]> {
  return fetchCachedResourceList<R2Bucket>(
    "r2",
    async () => {
      const cfg = await getConfig()
      try {
        const res = await cfRequest<any>("GET", `/accounts/${cfg.accountId}/r2/buckets`)
        return pickList<R2Bucket>(res, "buckets")
      } catch (e) {
        mapR2AuthError(e)
      }
    },
    options,
  )
}

export async function createR2Bucket(name: string): Promise<R2Bucket> {
  const cfg = await getConfig()
  try {
    const created = await cfRequest<R2Bucket>("POST", `/accounts/${cfg.accountId}/r2/buckets`, {
      name,
    })
    invalidateResourceCache("r2")
    return created
  } catch (e) {
    mapR2AuthError(e)
  }
}

export async function deleteR2Bucket(name: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(name)}`
    )
    invalidateResourceCache("r2")
  } catch (e) {
    mapR2AuthError(e)
  }
}

export async function getR2Bucket(name: string): Promise<R2Bucket> {
  const cfg = await getConfig()
  try {
    return await cfRequest<R2Bucket>(
      "GET",
      `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(name)}`
    )
  } catch (e) {
    mapR2AuthError(e)
  }
}

export interface R2Object {
  key: string
  size?: number
  etag?: string
  http_etag?: string
  uploaded?: string
  last_modified?: string
  storage_class?: string
  http_metadata?: Record<string, any>
  custom_metadata?: Record<string, any>
}

export interface ListR2ObjectsResult {
  objects: R2Object[]
  delimited_prefixes?: string[]
  cursor?: string
  truncated?: boolean
}

function encodeR2ObjectKey(key: string): string {
  return key
    .split("/")
    .map(seg => encodeURIComponent(seg))
    .join("/")
}

export async function listR2Objects(
  bucket: string,
  options: {
    prefix?: string
    cursor?: string
    per_page?: number
    delimiter?: string
  } = {}
): Promise<ListR2ObjectsResult> {
  const cfg = await getConfig()
  const params: string[] = []
  params.push(`per_page=${options.per_page ?? 50}`)
  if (options.prefix) params.push(`prefix=${encodeURIComponent(options.prefix)}`)
  if (options.cursor) params.push(`cursor=${encodeURIComponent(options.cursor)}`)
  if (options.delimiter) params.push(`delimiter=${encodeURIComponent(options.delimiter)}`)

  const path =
    `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(bucket)}/objects?${params.join("&")}`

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
    mapR2AuthError(e)
  }

  const result = json?.result
  let objects: R2Object[] = []
  let delimited_prefixes: string[] = []
  let cursor: string | undefined
  let truncated = false

  if (Array.isArray(result)) {
    objects = result
  } else if (result && typeof result === "object") {
    if (Array.isArray(result.objects)) objects = result.objects
    else if (Array.isArray(result.items)) objects = result.items
    if (Array.isArray(result.delimited_prefixes)) delimited_prefixes = result.delimited_prefixes
    else if (Array.isArray(result.prefixes)) delimited_prefixes = result.prefixes
    cursor = result.cursor ?? json?.result_info?.cursor
    truncated = !!(result.truncated ?? result.is_truncated)
  } else {
    cursor = json?.result_info?.cursor
  }

  objects = objects.map((o: any) => ({
    key: String(o.key ?? o.name ?? ""),
    size: o.size ?? o.content_length,
    etag: o.etag ?? o.http_etag,
    http_etag: o.http_etag,
    uploaded: o.uploaded ?? o.last_modified,
    last_modified: o.last_modified ?? o.uploaded,
    storage_class: o.storage_class,
    http_metadata: o.http_metadata,
    custom_metadata: o.custom_metadata,
  })).filter((o: R2Object) => o.key)

  return { objects, delimited_prefixes, cursor, truncated }
}

export async function getR2ObjectText(
  bucket: string,
  key: string
): Promise<string> {
  const cfg = await getConfig()
  const path =
    `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(bucket)}` +
    `/objects/${encodeR2ObjectKey(key)}`
  let text: string
  try {
    const resp = await fetch(BASE + path, {
      method: "GET",
      headers: { Authorization: `Bearer ${cfg.apiToken}` },
    })
    text = await resp.text()
    if (resp.status === 404) {
      throw new CFError("对象不存在", 404, [])
    }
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
    mapR2AuthError(e)
  }
  try {
    const j = JSON.parse(text)
    if (j && typeof j === "object" && "success" in j && j.result != null && typeof j.result !== "object") {
      return String(j.result)
    }
  } catch {
  }
  return text
}

export async function putR2ObjectText(
  bucket: string,
  key: string,
  content: string,
  contentType = "text/plain; charset=utf-8"
): Promise<void> {
  const cfg = await getConfig()
  const path =
    `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(bucket)}` +
    `/objects/${encodeR2ObjectKey(key)}`
  const resp = await fetch(BASE + path, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      "Content-Type": contentType,
    },
    body: content,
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
          json.errors?.map((e: any) => e.message).join("; ") ?? "上传失败",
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
  mapR2AuthError(failure)
}

export async function deleteR2Object(bucket: string, key: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/r2/buckets/${encodeURIComponent(bucket)}` +
        `/objects/${encodeR2ObjectKey(key)}`
    )
  } catch (e) {
    mapR2AuthError(e)
  }
}
