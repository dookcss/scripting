import { log } from "../../core/logging/logger"
import { Prefs, Session } from "../../domain/account/session"

export type { Prefs, Session } from "../../domain/account/session"

let db: SQLite.Database | null = null

function getDb(): SQLite.Database {
  if (db) return db
  const path = FileManager.documentsDirectory + "/kuw.db"
  db = SQLite.open(path)
  return db
}

async function ensureTables(): Promise<void> {
  const database = getDb()
  await database.createTable("kv", {
    columns: [
      { name: "key", type: "TEXT", primaryKey: true },
      { name: "value", type: "TEXT" },
    ],
    ifNotExists: true,
  })
}

export async function loadSession(): Promise<Session | null> {
  try {
    await ensureTables()
    const row = await getDb().fetchOne<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?",
      ["session"]
    )
    if (!row || !row.value) return null
    const session = JSON.parse(row.value) as Session

    if (session.avatarUrl) session.avatarUrl = session.avatarUrl.replace(/^http:\/\//, "https://")
    return session
  } catch (e) {
    log.warn("storage", "loadSession 失败:", e)
    return null
  }
}

export async function saveSession(session: Session): Promise<void> {
  await ensureTables()
  await getDb().execute(
    "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)",
    ["session", JSON.stringify(session)]
  )
}

export async function clearSession(): Promise<void> {
  try {
    await ensureTables()
    await getDb().execute("DELETE FROM kv WHERE key = ?", ["session"])
  } catch (e) {
    log.warn("storage", "clearSession 失败:", e)
  }
}

export async function loadAccounts(): Promise<Session[]> {
  try {
    await ensureTables()
    const row = await getDb().fetchOne<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?",
      ["accounts"]
    )
    if (!row || !row.value) return []
    const parsed = JSON.parse(row.value) as Session[]
    if (!Array.isArray(parsed)) return []

    for (const s of parsed) {
      if (s.avatarUrl) s.avatarUrl = s.avatarUrl.replace(/^http:\/\//, "https://")
    }
    return parsed
  } catch (e) {
    log.warn("storage", "loadAccounts 失败:", e)
    return []
  }
}

export async function saveAccount(session: Session): Promise<void> {
  try {
    await ensureTables()
    const accounts = await loadAccounts()
    const rest = accounts.filter((a) => a.userid !== session.userid)
    rest.unshift(session)
    await getDb().execute(
      "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)",
      ["accounts", JSON.stringify(rest)]
    )
  } catch (e) {
    log.warn("storage", "saveAccount 失败:", e)
  }
}

export async function removeAccount(userid: string): Promise<void> {
  try {
    await ensureTables()
    const accounts = await loadAccounts()
    const rest = accounts.filter((a) => a.userid !== userid)
    await getDb().execute(
      "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)",
      ["accounts", JSON.stringify(rest)]
    )
  } catch (e) {
    log.warn("storage", "removeAccount 失败:", e)
  }
}

export async function loadPrefs(): Promise<Prefs> {
  try {
    await ensureTables()
    const row = await getDb().fetchOne<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?",
      ["prefs"]
    )
    if (!row || !row.value) return { quality: "320" }
    const parsed = JSON.parse(row.value) as Prefs
    return { quality: parsed.quality ?? "320" }
  } catch {
    return { quality: "320" }
  }
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  await ensureTables()
  await getDb().execute(
    "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)",
    ["prefs", JSON.stringify(prefs)]
  )
}
