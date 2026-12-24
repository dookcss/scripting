import { ensureAppDirectories, getDatabasePath } from "./paths"

type DatabaseInstance = ReturnType<typeof SQLite.open>

let dbInstance: DatabaseInstance | null = null
let initPromise: Promise<DatabaseInstance> | null = null

const CURRENT_SCHEMA_VERSION = 3

async function readUserVersion(db: DatabaseInstance): Promise<number> {
  const row = await db.fetchOne<{ user_version: number } | null>("PRAGMA user_version")
  return Number(row?.user_version ?? 0)
}

async function migrateSchema(db: DatabaseInstance): Promise<void> {

  const version = await readUserVersion(db)
  if (version >= CURRENT_SCHEMA_VERSION) return

  if (version < 1) {
    await db.createTable("mail_drafts", {
      ifNotExists: true,
      columns: [
        { name: "id", type: "TEXT", primaryKey: true, notNull: true },
        { name: "account_id", type: "TEXT", notNull: true },
        { name: "to_addr", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "cc_addr", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "bcc_addr", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "subject", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "body", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "quoted_text", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "markdown_enabled", type: "INTEGER", notNull: true, defaultValue: 0 },
        { name: "include_signature", type: "INTEGER", notNull: true, defaultValue: 1 },
        { name: "in_reply_to", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "references_header", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "attachments_json", type: "TEXT", notNull: true, defaultValue: "[]" },
        { name: "updated_at", type: "INTEGER", notNull: true },
      ],
    })
    await db.createIndex("idx_mail_drafts_updated", {
      table: "mail_drafts",
      columns: ["updated_at"],
      ifNotExists: true,
    })

    await db.createTable("recent_contacts", {
      ifNotExists: true,
      columns: [
        {
          name: "email",
          type: "TEXT",
          primaryKey: true,
          notNull: true,
          collation: "nocase",
        },
        { name: "display_name", type: "TEXT", notNull: true, defaultValue: "" },
        { name: "use_count", type: "INTEGER", notNull: true, defaultValue: 1 },
        { name: "last_used_at", type: "INTEGER", notNull: true },
      ],
    })
    await db.createIndex("idx_recent_contacts_rank", {
      table: "recent_contacts",
      columns: ["last_used_at", "use_count"],
      ifNotExists: true,
    })

    await db.execute("PRAGMA user_version = 1")
  }

  if (version < 2) {
    await db.createTable("mail_thread_cache", {
      ifNotExists: true,
      columns: [
        { name: "cache_key", type: "TEXT", primaryKey: true, notNull: true },
        { name: "account_id", type: "TEXT", notNull: true },
        { name: "payload_json", type: "TEXT", notNull: true, defaultValue: "[]" },
        { name: "updated_at", type: "INTEGER", notNull: true },
      ],
    })
    await db.createIndex("idx_mail_thread_cache_updated", {
      table: "mail_thread_cache",
      columns: ["updated_at"],
      ifNotExists: true,
    })

    await db.execute("PRAGMA user_version = 2")
  }

  if (version < 3) {
    await db.createTable("mail_attachment_files", {
      ifNotExists: true,
      columns: [
        { name: "relative_path", type: "TEXT", primaryKey: true, notNull: true },
        { name: "account_id", type: "TEXT", notNull: true },
        { name: "folder", type: "TEXT", notNull: true },
        { name: "uid", type: "INTEGER", notNull: true },
        { name: "filename", type: "TEXT", notNull: true },
        { name: "size", type: "INTEGER", notNull: true, defaultValue: 0 },
        { name: "last_accessed_at", type: "INTEGER", notNull: true },
      ],
    })
    await db.createIndex("idx_mail_attachment_files_accessed", {
      table: "mail_attachment_files",
      columns: ["last_accessed_at"],
      ifNotExists: true,
    })

    await db.execute("PRAGMA user_version = 3")
  }
}

export async function getMailDatabase(): Promise<DatabaseInstance> {
  if (dbInstance) {
    if (initPromise) await initPromise
    return dbInstance
  }

  if (!initPromise) {
    initPromise = (async () => {
      ensureAppDirectories()
      const db = SQLite.open(getDatabasePath(), {
        journalMode: "wal",
        foreignKeysEnabled: true,
        busyMode: 5,
        readonly: false,
        label: "email-tools-main",
        maximumReaderCount: 4,
      })
      await migrateSchema(db)
      dbInstance = db
      return db
    })()
  }

  try {
    return await initPromise
  } catch (error) {
    initPromise = null
    throw error
  }
}
