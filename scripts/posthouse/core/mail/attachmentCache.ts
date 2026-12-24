import { Path } from "scripting"
import { base64ToBytes, safeAttachmentFileName } from "../../common"
import { getMailDatabase } from "../storage/database"
import {
  ensureAppDirectories,
  getAttachmentFilesDir,
  isManagedAttachmentFilePath,
  resolveDataPath,
  toRelativeDataPath,
} from "../storage/paths"
import type { MailAttachment, MailMessageDetail } from "../types"

export type AttachmentScope = {
  accountId: string
  folder: string
  uid: number
}

export type AttachmentCacheStats = {
  fileCount: number
  totalBytes: number
}

type AttachmentFileRow = {
  relative_path: string
  size: number
  last_accessed_at: number
}

const INLINE_DB_BYTE_LIMIT = 64 * 1024
const MAX_ATTACHMENT_CACHE_BYTES = 120 * 1024 * 1024
const MAX_ATTACHMENT_CACHE_FILES = 240
const ATTACHMENT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000
const PREVIEW_SUBDIR = "preview"

let pruneInFlight: Promise<void> | null = null

function hashToken(input: string): string {
  let hash = 2166136261
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function isPersistentScope(scope?: AttachmentScope): scope is AttachmentScope {
  if (!scope) return false
  return (
    Boolean(scope.accountId) &&
    Boolean(scope.folder) &&
    scope.uid > 0 &&
    scope.folder !== "SENT_LOCAL" &&
    scope.folder !== "QUOTED_HISTORY"
  )
}

function estimateAttachmentBytes(attachment: MailAttachment): number {
  if (typeof attachment.size === "number" && attachment.size > 0) {
    return attachment.size
  }
  if (!attachment.content) return 0
  return Math.floor((attachment.content.length * 3) / 4)
}

function shouldOffloadToDisk(attachment: MailAttachment): boolean {
  if (!attachment.isInline) return true
  return estimateAttachmentBytes(attachment) > INLINE_DB_BYTE_LIMIT
}

function appendFileSuffix(safeName: string, suffix: number): string {
  const dotIndex = safeName.lastIndexOf(".")
  if (dotIndex > 0 && dotIndex < safeName.length - 1) {
    return `${safeName.slice(0, dotIndex)}_${suffix}${safeName.slice(dotIndex)}`
  }
  return `${safeName}_${suffix}`
}

function buildScopedDir(scope: AttachmentScope): string {
  return Path.join(
    getAttachmentFilesDir(),
    hashToken(scope.accountId),
    `${hashToken(scope.folder)}_${scope.uid}`,
  )
}

function ensureDirectory(dir: string): void {
  if (!FileManager.existsSync(dir)) {
    FileManager.createDirectorySync(dir, true)
  }
}

async function writeBase64ToFile(
  absolutePath: string,
  base64Content: string,
): Promise<number> {
  const cleaned = base64Content.replace(/\s+/g, "")
  const nativeData = Data.fromBase64String(cleaned)
  if (nativeData) {
    await FileManager.writeAsData(absolutePath, nativeData)
    return nativeData.size
  }

  const bytes = base64ToBytes(cleaned)
  await FileManager.writeAsBytes(absolutePath, bytes)
  return bytes.byteLength
}

async function upsertAttachmentFileRecord(
  relativePath: string,
  scope: AttachmentScope,
  filename: string,
  size: number,
  now: number,
): Promise<void> {
  const db = await getMailDatabase()
  await db.execute(
    `INSERT INTO mail_attachment_files (
       relative_path, account_id, folder, uid, filename, size, last_accessed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(relative_path) DO UPDATE SET
       filename = excluded.filename,
       size = excluded.size,
       last_accessed_at = excluded.last_accessed_at`,
    [relativePath, scope.accountId, scope.folder, scope.uid, filename, size, now],
  )
}

function touchAttachmentAccess(relativePath: string): void {
  if (!relativePath || !isManagedAttachmentFilePath(relativePath)) return
  void (async () => {
    try {
      const db = await getMailDatabase()
      await db.execute(
        "UPDATE mail_attachment_files SET last_accessed_at = ? WHERE relative_path = ?",
        [Date.now(), relativePath],
      )
    } catch (error: unknown) {
      console.warn("[attachment-cache] 更新访问时间失败:", error)
    }
  })()
}

function removeEmptyParentDirectories(filePath: string): void {
  const rootDir = getAttachmentFilesDir()
  let current = Path.dirname(filePath)
  while (current.startsWith(rootDir) && current !== rootDir) {
    try {
      if (!FileManager.existsSync(current)) break
      const entries = FileManager.readDirectorySync(current)
      if (entries.length > 0) break
      FileManager.removeSync(current)
      current = Path.dirname(current)
    } catch {
      break
    }
  }
}

function removeManagedFileSync(relativePath: string): void {
  if (!isManagedAttachmentFilePath(relativePath)) return
  const absPath = resolveDataPath(relativePath)
  try {
    if (FileManager.existsSync(absPath)) {
      FileManager.removeSync(absPath)
    }
    removeEmptyParentDirectories(absPath)
  } catch (error: unknown) {
    console.warn("[attachment-cache] 删除缓存文件失败:", relativePath, error)
  }
}

export async function pruneAttachmentCache(): Promise<void> {
  if (pruneInFlight) return pruneInFlight

  pruneInFlight = (async () => {
    try {
      const db = await getMailDatabase()
      const rows = await db.fetchAll<AttachmentFileRow>(
        `SELECT relative_path, size, last_accessed_at
         FROM mail_attachment_files
         ORDER BY last_accessed_at DESC`,
      )
      if (rows.length === 0) return

      const cutoff = Date.now() - ATTACHMENT_CACHE_TTL_MS
      const toDelete: string[] = []
      let keptCount = 0
      let keptBytes = 0

      for (const row of rows) {
        const absPath = resolveDataPath(row.relative_path)
        const fileMissing = !FileManager.existsSync(absPath)
        const expired = Number(row.last_accessed_at) < cutoff
        const fileSize = Math.max(0, Number(row.size) || 0)
        const overCap =
          keptCount >= MAX_ATTACHMENT_CACHE_FILES ||
          (keptCount > 0 && keptBytes + fileSize > MAX_ATTACHMENT_CACHE_BYTES)

        if (fileMissing || expired || overCap) {
          toDelete.push(row.relative_path)
        } else {
          keptCount++
          keptBytes += fileSize
        }
      }

      if (toDelete.length === 0) return

      for (const relativePath of toDelete) {
        removeManagedFileSync(relativePath)
      }

      await db.transaction(
        toDelete.map(relativePath => ({
          sql: "DELETE FROM mail_attachment_files WHERE relative_path = ?",
          args: [relativePath],
        })),
      )
    } catch (error: unknown) {
      console.warn("[attachment-cache] 清理缓存失败:", error)
    } finally {
      pruneInFlight = null
    }
  })()

  return pruneInFlight
}

function resolveUniqueFileName(
  filename: string,
  usedNames: Map<string, number>,
): string {
  const safeBase = safeAttachmentFileName(filename)
  const key = safeBase.toLowerCase()
  const count = usedNames.get(key) ?? 0
  usedNames.set(key, count + 1)
  return count === 0 ? safeBase : appendFileSuffix(safeBase, count + 1)
}

export async function persistMailAttachmentsToDisk(
  scope: AttachmentScope,
  mail: MailMessageDetail,
): Promise<MailMessageDetail> {
  if (!mail.attachments?.length) return mail
  if (!isPersistentScope(scope)) {
    return {
      ...mail,
      attachments: mail.attachments.map(item => ({
        ...item,
        content: shouldOffloadToDisk(item) ? "" : item.content,
      })),
    }
  }

  ensureAppDirectories()
  const targetDir = buildScopedDir(scope)
  const usedNames = new Map<string, number>()
  const now = Date.now()
  let wroteAny = false

  const nextAttachments: MailAttachment[] = []

  for (const attachment of mail.attachments) {
    const fileName = resolveUniqueFileName(attachment.filename, usedNames)

    if (!shouldOffloadToDisk(attachment)) {
      nextAttachments.push(attachment)
      continue
    }

    const existingRelative = attachment.localPath
      ? toRelativeDataPath(attachment.localPath)
      : ""
    if (
      existingRelative &&
      isManagedAttachmentFilePath(existingRelative) &&
      FileManager.existsSync(resolveDataPath(existingRelative)) &&
      !attachment.content
    ) {
      touchAttachmentAccess(existingRelative)
      nextAttachments.push({
        ...attachment,
        content: "",
        localPath: existingRelative,
      })
      continue
    }

    if (!attachment.content) {
      nextAttachments.push({
        ...attachment,
        content: "",
        localPath: undefined,
      })
      continue
    }

    try {
      ensureDirectory(targetDir)
      const absPath = Path.join(targetDir, fileName)
      const relativePath = toRelativeDataPath(absPath)
      let writtenSize = estimateAttachmentBytes(attachment)

      let needsWrite = true
      if (FileManager.existsSync(absPath)) {
        try {
          const stat = FileManager.statSync(absPath)
          if (stat.size > 0 && (writtenSize === 0 || stat.size === writtenSize)) {
            writtenSize = stat.size
            needsWrite = false
          }
        } catch {
          needsWrite = true
        }
      }

      if (needsWrite) {
        writtenSize = await writeBase64ToFile(absPath, attachment.content)
        wroteAny = true
      }

      await upsertAttachmentFileRecord(
        relativePath,
        scope,
        attachment.filename,
        writtenSize,
        now,
      )

      nextAttachments.push({
        ...attachment,
        size: attachment.size || writtenSize,
        content: "",
        localPath: relativePath,
      })
    } catch (error: unknown) {
      console.warn("[attachment-cache] 附件落盘失败:", attachment.filename, error)
      nextAttachments.push({
        ...attachment,
        content: "",
      })
    }
  }

  if (wroteAny) {
    void pruneAttachmentCache()
  }

  return {
    ...mail,
    attachments: nextAttachments,
  }
}

function resolveScopedFileName(
  attachment: MailAttachment,
  index: number,
  siblings?: readonly MailAttachment[],
): string {
  const safeBase = safeAttachmentFileName(attachment.filename)
  if (!siblings?.length) {
    return safeBase
  }

  const targetKey = safeBase.toLowerCase()
  let occurrence = 0
  for (let i = 0; i < siblings.length; i++) {
    const candidate = siblings[i]
    const candidateKey = safeAttachmentFileName(candidate.filename).toLowerCase()
    if (candidateKey !== targetKey) continue
    if (candidate === attachment || i === index) {
      return occurrence === 0 ? safeBase : appendFileSuffix(safeBase, occurrence + 1)
    }
    occurrence++
  }
  return safeBase
}

export async function ensureAttachmentPreviewPath(
  attachment: MailAttachment,
  scope?: AttachmentScope,
  index = 0,
  siblingAttachments?: readonly MailAttachment[],
): Promise<string | null> {
  if (attachment.localPath) {
    const absPath = resolveDataPath(attachment.localPath)
    if (absPath && FileManager.existsSync(absPath)) {
      touchAttachmentAccess(toRelativeDataPath(attachment.localPath))
      return absPath
    }
  }

  if (!attachment.content) {
    return null
  }

  ensureAppDirectories()
  const safeBase = safeAttachmentFileName(attachment.filename)

  if (isPersistentScope(scope)) {
    const targetDir = buildScopedDir(scope)
    ensureDirectory(targetDir)
    const fileName = resolveScopedFileName(attachment, index, siblingAttachments)
    const absPath = Path.join(targetDir, fileName)
    const relativePath = toRelativeDataPath(absPath)

    let writtenSize = estimateAttachmentBytes(attachment)
    if (!FileManager.existsSync(absPath)) {
      writtenSize = await writeBase64ToFile(absPath, attachment.content)
      void pruneAttachmentCache()
    } else {
      try {
        const stat = FileManager.statSync(absPath)
        if (stat.size > 0) {
          writtenSize = stat.size
        } else {
          writtenSize = await writeBase64ToFile(absPath, attachment.content)
        }
      } catch {
        writtenSize = await writeBase64ToFile(absPath, attachment.content)
      }
    }

    try {
      await upsertAttachmentFileRecord(
        relativePath,
        scope,
        attachment.filename,
        writtenSize,
        Date.now(),
      )
    } catch (error: unknown) {
      console.warn("[attachment-cache] 记录预览附件索引失败:", error)
    }

    return absPath
  }

  const previewDir = Path.join(getAttachmentFilesDir(), PREVIEW_SUBDIR)
  ensureDirectory(previewDir)
  const absPath = Path.join(previewDir, safeBase)
  await writeBase64ToFile(absPath, attachment.content)
  return absPath
}

export function readAttachmentBase64Sync(attachment: MailAttachment): string {
  if (attachment.content) return attachment.content
  if (!attachment.localPath) return ""

  const absPath = resolveDataPath(attachment.localPath)
  if (!absPath || !FileManager.existsSync(absPath)) return ""

  try {
    const data = Data.fromFile(absPath)
    return data ? data.toBase64String() : ""
  } catch (error: unknown) {
    console.warn("[attachment-cache] 读取本地附件失败:", attachment.filename, error)
    return ""
  }
}

export function hydrateInlineAttachments(
  attachments: readonly MailAttachment[] | undefined,
): MailAttachment[] | undefined {
  if (!attachments?.length) return undefined

  let changed = false
  const hydrated = attachments.map(item => {
    if (!item.isInline || !item.contentId || item.content || !item.localPath) {
      return item
    }
    const content = readAttachmentBase64Sync(item)
    if (!content) return item
    changed = true
    return { ...item, content }
  })

  return changed ? hydrated : [...attachments]
}

export async function getAttachmentCacheStats(): Promise<AttachmentCacheStats> {
  try {
    const db = await getMailDatabase()
    const row = await db.fetchOne<{ file_count: number; total_bytes: number } | null>(
      "SELECT COUNT(*) AS file_count, COALESCE(SUM(size), 0) AS total_bytes FROM mail_attachment_files",
    )
    return {
      fileCount: Number(row?.file_count ?? 0),
      totalBytes: Number(row?.total_bytes ?? 0),
    }
  } catch (error: unknown) {
    console.warn("[attachment-cache] 读取缓存统计失败:", error)
    return { fileCount: 0, totalBytes: 0 }
  }
}

export async function clearAttachmentCache(): Promise<void> {
  try {
    const db = await getMailDatabase()
    await db.execute("DELETE FROM mail_attachment_files")
    const dir = getAttachmentFilesDir()
    if (FileManager.existsSync(dir)) {
      FileManager.removeSync(dir)
    }
    ensureAppDirectories()
  } catch (error: unknown) {
    console.warn("[attachment-cache] 清空附件缓存失败:", error)
  }
}
