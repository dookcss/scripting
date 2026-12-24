import { getMailDatabase } from "../storage/database"
import type { MailAddress } from "../types"

const MAX_CONTACTS = 200

export type RecentContact = {
  email: string
  displayName: string
  useCount: number
  lastUsedAt: number
}

type ContactRow = {
  email: string
  display_name: string
  use_count: number
  last_used_at: number
}

function rowToContact(row: ContactRow): RecentContact {
  return {
    email: row.email,
    displayName: row.display_name,
    useCount: row.use_count,
    lastUsedAt: row.last_used_at,
  }
}

function normalizeEmailToken(raw: string): { email: string; displayName: string } | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const bracketMatch = trimmed.match(/^(.*)<([^<>\s]+@[^<>\s]+)>$/)
  if (bracketMatch) {
    const displayName = bracketMatch[1].trim().replace(/^["']|["']$/g, "")
    const email = bracketMatch[2].trim().toLowerCase()
    return { email, displayName }
  }
  if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(trimmed)) {
    return { email: trimmed.toLowerCase(), displayName: "" }
  }
  return null
}

export async function recordSentRecipients(
  rawRecipients: readonly string[],
  selfEmail?: string,
): Promise<void> {
  const normalizedSelf = selfEmail?.trim().toLowerCase() ?? ""
  const items: MailAddress[] = []
  for (const raw of rawRecipients) {
    const parsed = normalizeEmailToken(raw)
    if (!parsed || parsed.email === normalizedSelf) continue
    items.push({ address: parsed.email, name: parsed.displayName || undefined })
  }
  await upsertContacts(items, 1)
}

export async function seedContactsFromMessages(
  addresses: readonly MailAddress[],
  selfEmail?: string,
): Promise<void> {
  await upsertContacts(addresses, 0, selfEmail)
}

async function upsertContacts(
  addresses: readonly MailAddress[],
  weightIncrement: number,
  selfEmail?: string,
): Promise<void> {
  if (addresses.length === 0) return
  const normalizedSelf = selfEmail?.trim().toLowerCase() ?? ""
  const now = Date.now()

  const deduped = new Map<string, string>()
  for (const item of addresses) {
    const email = item.address?.trim().toLowerCase()
    if (!email || !email.includes("@") || email === normalizedSelf) continue
    const name = item.name?.trim() || ""
    const prev = deduped.get(email)
    if (prev == null || (!prev && name)) {
      deduped.set(email, name)
    }
  }
  if (deduped.size === 0) return

  const db = await getMailDatabase()
  const steps = [...deduped.entries()].map(([email, displayName]) => ({
    sql: `
      INSERT INTO recent_contacts (email, display_name, use_count, last_used_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        display_name = CASE
          WHEN excluded.display_name != '' THEN excluded.display_name
          ELSE recent_contacts.display_name
        END,
        use_count = recent_contacts.use_count + ?,
        last_used_at = MAX(recent_contacts.last_used_at, excluded.last_used_at)
    `,
    args: [email, displayName, Math.max(1, weightIncrement), now, weightIncrement],
  }))

  await db.transaction(steps)

  await db.execute(
    `
      DELETE FROM recent_contacts
      WHERE email NOT IN (
        SELECT email FROM recent_contacts
        ORDER BY use_count DESC, last_used_at DESC
        LIMIT ?
      )
    `,
    [MAX_CONTACTS],
  )
}

export async function listRecentContacts(
  keyword = "",
  limit = 30,
): Promise<RecentContact[]> {
  const db = await getMailDatabase()
  const clean = keyword.trim().toLowerCase()
  const capped = Math.max(1, Math.min(100, limit))

  if (!clean) {
    const rows = await db.fetchAll<ContactRow>(
      "SELECT * FROM recent_contacts ORDER BY last_used_at DESC, use_count DESC LIMIT ?",
      [capped],
    )
    return rows.map(rowToContact)
  }

  const pattern = `%${clean}%`
  const rows = await db.fetchAll<ContactRow>(
    `
      SELECT * FROM recent_contacts
      WHERE LOWER(email) LIKE ? OR LOWER(display_name) LIKE ?
      ORDER BY use_count DESC, last_used_at DESC
      LIMIT ?
    `,
    [pattern, pattern, capped],
  )
  return rows.map(rowToContact)
}

export async function removeRecentContact(email: string): Promise<void> {
  const clean = email.trim().toLowerCase()
  if (!clean) return
  const db = await getMailDatabase()
  await db.transaction([
    {
      sql: "DELETE FROM recent_contacts WHERE email = ?",
      args: [clean],
    },
  ])
}
