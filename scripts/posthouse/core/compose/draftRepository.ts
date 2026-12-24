import { getMailDatabase } from "../storage/database"
import {
  isManagedDraftFilePath,
  resolveDataPath,
  toRelativeDataPath,
} from "../storage/paths"

const MAX_DRAFTS = 50

export type DraftAttachmentRecord = {
  name: string

  path: string
  size: number
  mimeType?: string
}

export type StoredMailDraft = {
  id: string
  accountId: string
  to: string
  cc: string
  bcc: string
  subject: string
  body: string
  quotedText: string
  markdownEnabled: boolean
  includeSignature: boolean
  inReplyTo: string
  references: string
  attachments: DraftAttachmentRecord[]
  updatedAt: number
}

type DraftRow = {
  id: string
  account_id: string
  to_addr: string
  cc_addr: string
  bcc_addr: string
  subject: string
  body: string
  quoted_text: string
  markdown_enabled: number
  include_signature: number
  in_reply_to: string
  references_header: string
  attachments_json: string
  updated_at: number
}

function parseAttachments(rawJson: string): DraftAttachmentRecord[] {
  if (!rawJson) return []
  try {
    const parsed = JSON.parse(rawJson)
    if (!Array.isArray(parsed)) return []
    const items: DraftAttachmentRecord[] = []
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue
      const record = item as Record<string, unknown>
      const name = typeof record.name === "string" ? record.name : ""
      const storedPath = typeof record.path === "string" ? record.path : ""
      const size = typeof record.size === "number" ? record.size : 0
      const mimeType = typeof record.mimeType === "string" ? record.mimeType : undefined
      if (name && storedPath) {
        items.push({
          name,
          path: resolveDataPath(storedPath),
          size,
          mimeType,
        })
      }
    }
    return items
  } catch {
    return []
  }
}

function rowToDraft(row: DraftRow): StoredMailDraft {
  return {
    id: row.id,
    accountId: row.account_id,
    to: row.to_addr,
    cc: row.cc_addr,
    bcc: row.bcc_addr,
    subject: row.subject,
    body: row.body,
    quotedText: row.quoted_text,
    markdownEnabled: row.markdown_enabled === 1,
    includeSignature: row.include_signature !== 0,
    inReplyTo: row.in_reply_to,
    references: row.references_header,
    attachments: parseAttachments(row.attachments_json),
    updatedAt: row.updated_at,
  }
}

export function createDraftId(): string {
  return `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export async function listDrafts(accountId?: string): Promise<StoredMailDraft[]> {
  const db = await getMailDatabase()
  const rows = accountId
    ? await db.fetchAll<DraftRow>(
        "SELECT * FROM mail_drafts WHERE account_id = ? ORDER BY updated_at DESC",
        [accountId],
      )
    : await db.fetchAll<DraftRow>(
        "SELECT * FROM mail_drafts ORDER BY updated_at DESC",
      )
  return rows.map(rowToDraft)
}

export async function getDraft(draftId: string): Promise<StoredMailDraft | null> {
  if (!draftId) return null
  const db = await getMailDatabase()
  const row = await db.fetchOne<DraftRow | null>(
    "SELECT * FROM mail_drafts WHERE id = ? LIMIT 1",
    [draftId],
  )
  return row ? rowToDraft(row) : null
}

export async function countDrafts(accountId?: string): Promise<number> {
  const db = await getMailDatabase()
  const row = accountId
    ? await db.fetchOne<{ total: number } | null>(
        "SELECT COUNT(*) AS total FROM mail_drafts WHERE account_id = ?",
        [accountId],
      )
    : await db.fetchOne<{ total: number } | null>(
        "SELECT COUNT(*) AS total FROM mail_drafts",
      )
  return Number(row?.total ?? 0)
}

async function gcOrphanedManagedFiles(candidatePaths: readonly string[]): Promise<void> {
  const managedCandidates = candidatePaths
    .map(path => toRelativeDataPath(path))
    .filter(rel => isManagedDraftFilePath(rel))
  if (managedCandidates.length === 0) return

  const db = await getMailDatabase()
  const remainingRows = await db.fetchAll<{ attachments_json: string }>(
    "SELECT attachments_json FROM mail_drafts",
  )
  const stillReferenced = new Set<string>()
  for (const row of remainingRows) {
    for (const att of parseAttachments(row.attachments_json)) {
      stillReferenced.add(toRelativeDataPath(att.path))
    }
  }

  for (const rel of managedCandidates) {
    if (stillReferenced.has(rel)) continue
    const absPath = resolveDataPath(rel)
    try {
      if (FileManager.existsSync(absPath)) {
        FileManager.removeSync(absPath)
      }
    } catch (error) {
      console.warn("[draft] 清理淘汰草稿附件失败:", absPath, error)
    }
  }
}

export async function saveDraft(
  draft: Omit<StoredMailDraft, "updatedAt"> & { updatedAt?: number },
): Promise<StoredMailDraft> {
  const db = await getMailDatabase()
  const updatedAt = draft.updatedAt ?? Date.now()
  const normalizedAttachments = draft.attachments.map(att => ({
    name: att.name,
    path: toRelativeDataPath(att.path),
    size: att.size,
    mimeType: att.mimeType,
  }))
  const attachmentsJson = JSON.stringify(normalizedAttachments)

  await db.transaction([
    {
      sql: `
        INSERT INTO mail_drafts (
          id, account_id, to_addr, cc_addr, bcc_addr,
          subject, body, quoted_text, markdown_enabled, include_signature,
          in_reply_to, references_header, attachments_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          account_id = excluded.account_id,
          to_addr = excluded.to_addr,
          cc_addr = excluded.cc_addr,
          bcc_addr = excluded.bcc_addr,
          subject = excluded.subject,
          body = excluded.body,
          quoted_text = excluded.quoted_text,
          markdown_enabled = excluded.markdown_enabled,
          include_signature = excluded.include_signature,
          in_reply_to = excluded.in_reply_to,
          references_header = excluded.references_header,
          attachments_json = excluded.attachments_json,
          updated_at = excluded.updated_at
      `,
      args: [
        draft.id,
        draft.accountId,
        draft.to,
        draft.cc,
        draft.bcc,
        draft.subject,
        draft.body,
        draft.quotedText,
        draft.markdownEnabled ? 1 : 0,
        draft.includeSignature ? 1 : 0,
        draft.inReplyTo,
        draft.references,
        attachmentsJson,
        updatedAt,
      ],
    },
  ])

  const overflowRows = await db.fetchAll<{ id: string; attachments_json: string }>(
    `SELECT id, attachments_json FROM mail_drafts ORDER BY updated_at DESC LIMIT -1 OFFSET ?`,
    [MAX_DRAFTS],
  )
  if (overflowRows.length > 0) {
    const expiredIds = overflowRows.map(r => r.id)
    const placeholders = expiredIds.map(() => "?").join(",")
    await db.transaction([
      {
        sql: `DELETE FROM mail_drafts WHERE id IN (${placeholders})`,
        args: expiredIds,
      },
    ])
    const orphanedPaths = overflowRows.flatMap(r =>
      parseAttachments(r.attachments_json).map(item => item.path),
    )
    await gcOrphanedManagedFiles(orphanedPaths)
  }

  return {
    ...draft,
    attachments: draft.attachments.map(att => ({
      ...att,
      path: resolveDataPath(att.path),
    })),
    updatedAt,
  }
}

export async function deleteDraft(draftId: string): Promise<void> {
  if (!draftId) return
  const db = await getMailDatabase()
  const existing = await getDraft(draftId)
  await db.transaction([
    {
      sql: "DELETE FROM mail_drafts WHERE id = ?",
      args: [draftId],
    },
  ])
  if (existing && existing.attachments.length > 0) {
    await gcOrphanedManagedFiles(existing.attachments.map(item => item.path))
  }
}
