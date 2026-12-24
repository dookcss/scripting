import { getMailDatabase } from "../storage/database"
import type { MailMessageDetail } from "../types"
import { persistMailAttachmentsToDisk } from "./attachmentCache"

export type CachedThreadEntry = {
  folder: string
  uid: number
  mail: MailMessageDetail
}

type ThreadCacheRow = {
  payload_json: string
  updated_at: number
}

const MAX_CACHE_ENTRIES = 120
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000

function buildThreadCacheKey(accountId: string, normalizedSubject: string): string {
  return `${accountId}::${normalizedSubject.trim().toLowerCase()}`
}

export async function readThreadCache(
  accountId: string,
  normalizedSubject: string,
): Promise<CachedThreadEntry[]> {
  if (!accountId || !normalizedSubject.trim()) return []

  try {
    const db = await getMailDatabase()
    const key = buildThreadCacheKey(accountId, normalizedSubject)
    const row = await db.fetchOne<ThreadCacheRow | null>(
      "SELECT payload_json, updated_at FROM mail_thread_cache WHERE cache_key = ?",
      [key],
    )
    if (!row) return []
    if (Date.now() - Number(row.updated_at) > CACHE_TTL_MS) {
      await db.execute("DELETE FROM mail_thread_cache WHERE cache_key = ?", [key])
      return []
    }

    const parsed = JSON.parse(row.payload_json)
    if (!Array.isArray(parsed)) return []
    return parsed as CachedThreadEntry[]
  } catch (error: unknown) {
    console.warn("[thread-cache] 读取缓存失败:", error)
    return []
  }
}

export async function writeThreadCache(
  accountId: string,
  normalizedSubject: string,
  entries: readonly CachedThreadEntry[],
): Promise<void> {
  if (!accountId || !normalizedSubject.trim() || entries.length < 2) return

  try {
    const db = await getMailDatabase()
    const key = buildThreadCacheKey(accountId, normalizedSubject)
    const compact: CachedThreadEntry[] = []
    for (const entry of entries) {
      const persistedMail = await persistMailAttachmentsToDisk(
        { accountId, folder: entry.folder, uid: entry.uid },
        entry.mail,
      )
      compact.push({
        folder: entry.folder,
        uid: entry.uid,
        mail: persistedMail,
      })
    }
    const payload = JSON.stringify(compact)
    const now = Date.now()

    await db.transaction([
      {
        sql: `INSERT INTO mail_thread_cache (cache_key, account_id, payload_json, updated_at)
              VALUES (?, ?, ?, ?)
              ON CONFLICT(cache_key) DO UPDATE SET
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at`,
        args: [key, accountId, payload, now],
      },
      {
        sql: `DELETE FROM mail_thread_cache
              WHERE cache_key IN (
                SELECT cache_key FROM mail_thread_cache
                ORDER BY updated_at DESC
                LIMIT -1 OFFSET ?
              )`,
        args: [MAX_CACHE_ENTRIES],
      },
    ])
  } catch (error: unknown) {
    console.warn("[thread-cache] 写入缓存失败:", error)
  }
}
