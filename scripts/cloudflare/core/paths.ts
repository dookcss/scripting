export const SHARED_ROOT = `${FileManager.appGroupDocumentsDirectory}/Cloudflare`

export const CONFIG_PATH = `${SHARED_ROOT}/config.json`
export const USAGE_CACHE_PATH = `${SHARED_ROOT}/usage-cache.json`
export const RESOURCE_CACHE_PATH = `${SHARED_ROOT}/resource-cache.json`
export const ZONES_CACHE_PATH = `${SHARED_ROOT}/zones-cache.json`
export const WIDGET_SNAPSHOT_PATH = `${SHARED_ROOT}/widget-snapshot.json`
export const WIDGET_STATE_PATH = `${SHARED_ROOT}/widget-state.json`
export const MIGRATION_MARKER_PATH = `${SHARED_ROOT}/.migrated-appgroup-v1`

export const LEGACY_CONFIG_PATH = `${FileManager.documentsDirectory}/cf-workers-config.json`
export const LEGACY_USAGE_CACHE_PATH = `${FileManager.documentsDirectory}/cf-usage-cache.json`

export async function ensureSharedRoot(): Promise<void> {
  if (!(await FileManager.exists(SHARED_ROOT))) {
    await FileManager.createDirectory(SHARED_ROOT, true)
  }
}

export function ensureSharedRootSync(): void {
  if (!FileManager.existsSync(SHARED_ROOT)) {
    FileManager.createDirectorySync(SHARED_ROOT, true)
  }
}
