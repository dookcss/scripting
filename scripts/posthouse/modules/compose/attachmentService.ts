import { Path } from "scripting"
import { bytesToBase64, extractFileName, formatBytes } from "../../common"
import type { AppResult } from "../../common"
import { fail, ok } from "../../common"
import { getDraftFilesDir } from "../../core"
import type { DraftAttachmentRecord } from "../../core"
import type { ForwardedAttachmentSource } from "../mail-detail/replyDraftBuilder"

export type PendingAttachment = {
  name: string
  path: string
  size: number
  mimeType?: string

  sizeLabel: string
}

export type EncodedAttachment = {
  filename: string
  content: string
  mimeType: string
}

export const MAX_SINGLE_ATTACHMENT_BYTES = 20 * 1024 * 1024
export const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024

function ensureDraftFilesDir(): string {
  const dir = getDraftFilesDir()
  if (!FileManager.existsSync(dir)) {
    FileManager.createDirectorySync(dir, true)
  }
  return dir
}

function sanitizeFileName(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]/g, "_")
  return cleaned || fallback
}

async function readFileSize(path: string): Promise<number> {
  try {
    const data = await FileManager.readAsData(path)
    return data.size
  } catch (error: unknown) {
    console.error(
      `读取附件体积失败：${path}`,
      error instanceof Error ? error.message : String(error),
    )
    return 0
  }
}

function toPendingAttachment(
  path: string,
  size: number,
  nameOverride?: string,
  mimeType?: string,
): PendingAttachment {
  return {
    name: nameOverride || extractFileName(path),
    path,
    size,
    mimeType,
    sizeLabel: formatBytes(size),
  }
}

export function restoreAttachmentsFromDraft(
  records: readonly DraftAttachmentRecord[],
): PendingAttachment[] {
  const restored: PendingAttachment[] = []
  for (const record of records) {
    if (!record.path) continue
    restored.push(
      toPendingAttachment(record.path, record.size, record.name, record.mimeType),
    )
  }
  return restored
}

export function toDraftAttachmentRecords(
  attachments: readonly PendingAttachment[],
): DraftAttachmentRecord[] {
  return attachments.map(item => ({
    name: item.name,
    path: item.path,
    size: item.size,
    mimeType: item.mimeType,
  }))
}

export async function appendAttachments(
  current: readonly PendingAttachment[],
  pickedPaths: readonly string[],
): Promise<PendingAttachment[]> {
  const result = current.slice()
  const known = new Set(current.map(item => item.path))

  for (const path of pickedPaths) {
    if (known.has(path)) continue
    known.add(path)
    const size = await readFileSize(path)
    const mimeType = FileManager.mimeType(path) || undefined
    result.push(toPendingAttachment(path, size, undefined, mimeType))
  }
  return result
}

export async function appendPhotoAttachments(
  current: readonly PendingAttachment[],
  images: readonly UIImage[],
): Promise<PendingAttachment[]> {
  if (images.length === 0) return current.slice()
  const dir = ensureDraftFilesDir()
  const result = current.slice()
  const stamp = Date.now()

  for (let i = 0; i < images.length; i++) {
    const img = images[i]
    const jpegData = img.toJPEGData(0.85)
    const pngData = jpegData ? null : img.toPNGData()
    const imageData = jpegData ?? pngData
    if (!imageData) continue

    const ext = jpegData ? "jpg" : "png"
    const mimeType = jpegData ? "image/jpeg" : "image/png"
    const fileName = `照片_${stamp}_${i + 1}.${ext}`
    const filePath = Path.join(dir, fileName)
    await FileManager.writeAsData(filePath, imageData)
    result.push(toPendingAttachment(filePath, imageData.size, fileName, mimeType))
  }

  return result
}

export async function materializeForwardedAttachments(
  sources: readonly ForwardedAttachmentSource[],
): Promise<PendingAttachment[]> {
  if (sources.length === 0) return []
  const dir = ensureDraftFilesDir()
  const result: PendingAttachment[] = []
  const stamp = Date.now()

  for (let i = 0; i < sources.length; i++) {
    const item = sources[i]
    const cleanBase64 = item.content.replace(/\s+/g, "")
    const data = Data.fromBase64String(cleanBase64)
    if (!data) continue

    const safeName = sanitizeFileName(item.filename, `forwarded_${i + 1}.bin`)
    const storedName = `fwd_${stamp}_${i + 1}_${safeName}`
    const filePath = Path.join(dir, storedName)
    await FileManager.writeAsData(filePath, data)
    result.push(
      toPendingAttachment(filePath, data.size, safeName, item.mimeType),
    )
  }

  return result
}

export function removeAttachmentAt(
  current: readonly PendingAttachment[],
  index: number,
): PendingAttachment[] {
  return current.filter((_, itemIndex) => itemIndex !== index)
}

export function totalAttachmentBytes(
  attachments: readonly PendingAttachment[],
): number {
  return attachments.reduce((sum, item) => sum + (item.size || 0), 0)
}

export async function encodeAttachments(
  attachments: readonly PendingAttachment[],
): Promise<AppResult<EncodedAttachment[]>> {
  const totalBytes = totalAttachmentBytes(attachments)
  if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
    return fail(
      "validation",
      `附件总体积 ${formatBytes(totalBytes)} 超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)} 上限，请适当删减`,
      "attachments_total_too_large",
    )
  }

  const encoded: EncodedAttachment[] = []
  for (const attachment of attachments) {
    try {
      const data = await FileManager.readAsData(attachment.path)
      const bytes = data.toUint8Array()
      if (!bytes) {
        return fail(
          "validation",
          `附件「${attachment.name}」读取失败或文件已不存在`,
          "attachment_unreadable",
        )
      }
      if (bytes.length > MAX_SINGLE_ATTACHMENT_BYTES) {
        return fail(
          "validation",
          `附件「${attachment.name}」超过 ${formatBytes(MAX_SINGLE_ATTACHMENT_BYTES)} 上限`,
          "attachment_too_large",
        )
      }

      encoded.push({
        filename: attachment.name,
        content: bytesToBase64(bytes),
        mimeType:
          attachment.mimeType ||
          FileManager.mimeType(attachment.path) ||
          "application/octet-stream",
      })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return fail(
        "validation",
        `无法读取附件「${attachment.name}」：${message}`,
        "attachment_unreadable",
      )
    }
  }

  return ok(encoded)
}
