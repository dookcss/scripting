import { Script, Widget } from "scripting"
import {
  CONFIG_PATH,
  LEGACY_CONFIG_PATH,
  LEGACY_USAGE_CACHE_PATH,
  MIGRATION_MARKER_PATH,
  RESOURCE_CACHE_PATH,
  USAGE_CACHE_PATH,
  WIDGET_SNAPSHOT_PATH,
  ZONES_CACHE_PATH,
  ensureSharedRoot,
} from "./paths"

export interface CFConfig {
  apiToken: string
  accountId: string
  zoneId?: string
  zoneName?: string
}

let configCache: CFConfig | null | undefined = undefined
let configLoadPromise: Promise<CFConfig | null> | null = null
let migrationPromise: Promise<void> | null = null

function canAccessLegacyDocuments(): boolean {
  return Script.env !== "widget" && Script.env !== "app_intents"
}

function reloadWidgetsSafely(): void {
  try {
    if (typeof Widget?.reloadAll === "function") {
      Widget.reloadAll()
    }
  } catch {

  }
}

async function ensureMigrated(): Promise<void> {
  if (migrationPromise) return migrationPromise
  migrationPromise = (async () => {
    try {
      await ensureSharedRoot()
      if (await FileManager.exists(MIGRATION_MARKER_PATH)) return
      if (!canAccessLegacyDocuments()) return

      if (!(await FileManager.exists(CONFIG_PATH)) && (await FileManager.exists(LEGACY_CONFIG_PATH))) {
        const rawCfg = await FileManager.readAsString(LEGACY_CONFIG_PATH, "utf8")
        if (rawCfg.trim()) {
          await FileManager.writeAsString(CONFIG_PATH, rawCfg, "utf8")
        }
      }

      if (!(await FileManager.exists(USAGE_CACHE_PATH)) && (await FileManager.exists(LEGACY_USAGE_CACHE_PATH))) {
        const rawUsage = await FileManager.readAsString(LEGACY_USAGE_CACHE_PATH, "utf8")
        if (rawUsage.trim()) {
          await FileManager.writeAsString(USAGE_CACHE_PATH, rawUsage, "utf8")
        }
      }

      await FileManager.writeAsString(
        MIGRATION_MARKER_PATH,
        JSON.stringify({ migratedAt: new Date().toISOString() }),
        "utf8",
      )

      if (await FileManager.exists(LEGACY_CONFIG_PATH)) {
        await FileManager.remove(LEGACY_CONFIG_PATH).catch(() => {})
      }
      if (await FileManager.exists(LEGACY_USAGE_CACHE_PATH)) {
        await FileManager.remove(LEGACY_USAGE_CACHE_PATH).catch(() => {})
      }
    } catch {

    }
  })()
  return migrationPromise
}

async function readConfigFromDisk(): Promise<CFConfig | null> {
  await ensureMigrated()
  if (!(await FileManager.exists(CONFIG_PATH))) return null
  const raw = await FileManager.readAsString(CONFIG_PATH, "utf8")
  try {
    return JSON.parse(raw) as CFConfig
  } catch {
    return null
  }
}

export async function loadConfig(): Promise<CFConfig | null> {
  if (configCache === undefined) {
    if (!configLoadPromise) {
      configLoadPromise = readConfigFromDisk()
        .then(loaded => {
          configCache = loaded
          return loaded
        })
        .finally(() => {
          configLoadPromise = null
        })
    }
    await configLoadPromise
  }
  return configCache ? { ...configCache } : null
}

export function invalidateConfigCache(): void {
  configCache = undefined
  configLoadPromise = null
}

export async function saveConfig(
  config: CFConfig,
  options?: { reloadWidget?: boolean },
): Promise<void> {
  await ensureMigrated()
  await ensureSharedRoot()
  await FileManager.writeAsString(CONFIG_PATH, JSON.stringify(config, null, 2), "utf8")
  configCache = { ...config }
  if (options?.reloadWidget !== false) {
    reloadWidgetsSafely()
  }
}

export async function deleteConfig(): Promise<void> {
  await ensureMigrated()
  if (await FileManager.exists(CONFIG_PATH)) {
    await FileManager.remove(CONFIG_PATH)
  }
  if (await FileManager.exists(USAGE_CACHE_PATH)) {
    await FileManager.remove(USAGE_CACHE_PATH).catch(() => {})
  }
  if (await FileManager.exists(ZONES_CACHE_PATH)) {
    await FileManager.remove(ZONES_CACHE_PATH).catch(() => {})
  }
  if (await FileManager.exists(RESOURCE_CACHE_PATH)) {
    await FileManager.remove(RESOURCE_CACHE_PATH).catch(() => {})
  }
  if (await FileManager.exists(WIDGET_SNAPSHOT_PATH)) {
    await FileManager.remove(WIDGET_SNAPSHOT_PATH).catch(() => {})
  }
  if (canAccessLegacyDocuments() && (await FileManager.exists(LEGACY_CONFIG_PATH))) {
    await FileManager.remove(LEGACY_CONFIG_PATH).catch(() => {})
  }
  configCache = null
  reloadWidgetsSafely()
}

export async function loadUsageCache(): Promise<any | null> {
  await ensureMigrated()
  if (!(await FileManager.exists(USAGE_CACHE_PATH))) return null
  try {
    const raw = await FileManager.readAsString(USAGE_CACHE_PATH, "utf8")
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export async function saveUsageCache(data: any): Promise<void> {
  try {
    await ensureSharedRoot()
    await FileManager.writeAsString(USAGE_CACHE_PATH, JSON.stringify(data), "utf8")
  } catch {

  }
}

export async function clearResourceCacheFile(): Promise<void> {
  try {
    if (await FileManager.exists(RESOURCE_CACHE_PATH)) {
      await FileManager.remove(RESOURCE_CACHE_PATH)
    }
    if (await FileManager.exists(ZONES_CACHE_PATH)) {
      await FileManager.remove(ZONES_CACHE_PATH)
    }
  } catch {

  }
}
