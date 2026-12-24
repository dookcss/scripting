const LEGACY_KEYS: readonly string[] = [
  "mail_fab_pos_v1",
  "mail_list_fab_pos_v1",
  "mail_fab_pos_v2",
  "mail_list_fab_pos_v2",
  "mail_fab_anchor_v1",
]

const LEGACY_SCRIPT_PREFIX = "邮箱工具-]:#{+"
const RENAME_MIGRATION_FLAG_KEY = "migrated_from_email_tools_v1"
const RENAMED_STORAGE_KEYS: readonly string[] = [
  "email_accounts_v1",
  "email_active_account_v1",
  "email_proxy_settings_v1",
  "mail_rail_anchor_list",
  "mail_rail_anchor_detail",
]

let renameMigratedInMemory = false

function shouldMigrateKey(key: string): boolean {
  if (!Storage.contains(key)) return true
  if (key === "email_accounts_v1") {
    const existing = Storage.get<unknown[]>(key)
    return !Array.isArray(existing) || existing.length === 0
  }
  return Storage.get(key) == null
}

export function migrateLegacyScriptStorage(): number {
  if (renameMigratedInMemory) return 0
  if (Storage.get<boolean>(RENAME_MIGRATION_FLAG_KEY) === true) {
    renameMigratedInMemory = true
    return 0
  }

  let migratedCount = 0
  for (const key of RENAMED_STORAGE_KEYS) {
    if (!shouldMigrateKey(key)) continue
    const legacyValue = Storage.get<unknown>(`${LEGACY_SCRIPT_PREFIX}${key}`, {
      shared: true,
    })
    if (legacyValue == null) continue
    if (Storage.set(key, legacyValue)) {
      migratedCount += 1
    }
  }

  Storage.set(RENAME_MIGRATION_FLAG_KEY, true)
  renameMigratedInMemory = true
  return migratedCount
}

export function pruneLegacyStorage(): number {
  let removed = 0
  for (const key of LEGACY_KEYS) {
    if (Storage.get(key) != null) {
      Storage.remove(key)
      removed += 1
    }
  }
  return removed
}
