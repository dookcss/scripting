import { clearResourceCacheFile, loadConfig } from "../core/config"
import { RESOURCE_CACHE_PATH, ZONES_CACHE_PATH, ensureSharedRoot } from "../core/paths"

export type ResourceCacheKey = "zones" | "workers" | "pages" | "tunnels" | "kvs" | "r2" | "d1"

interface CacheEntry<T> {
  fetchedAt: number
  items: T[]
}

interface ResourceCacheFile {
  accountId: string
  buckets: Partial<Record<ResourceCacheKey, CacheEntry<any>>>
}

const MEMORY_TTL_MS = 60_000

let diskState: ResourceCacheFile | null | undefined = undefined
let diskLoadPromise: Promise<ResourceCacheFile | null> | null = null
let writeChain: Promise<void> = Promise.resolve()

const memoryCache = new Map<string, CacheEntry<any>>()
const inFlight = new Map<string, Promise<any[]>>()

function memKey(accountId: string, key: ResourceCacheKey): string {
  return `${accountId}:${key}`
}

async function readDiskState(): Promise<ResourceCacheFile | null> {
  if (diskState !== undefined) return diskState
  if (!diskLoadPromise) {
    diskLoadPromise = (async () => {
      try {
        if (await FileManager.exists(RESOURCE_CACHE_PATH)) {
          const raw = await FileManager.readAsString(RESOURCE_CACHE_PATH, "utf8")
          const parsed = JSON.parse(raw) as Partial<ResourceCacheFile>
          if (parsed && typeof parsed.accountId === "string" && parsed.buckets && typeof parsed.buckets === "object") {
            diskState = { accountId: parsed.accountId, buckets: parsed.buckets }
            return diskState
          }
        }
        if (await FileManager.exists(ZONES_CACHE_PATH)) {
          const raw = await FileManager.readAsString(ZONES_CACHE_PATH, "utf8")
          const parsed = JSON.parse(raw)
          if (parsed && typeof parsed.accountId === "string" && Array.isArray(parsed.zones)) {
            diskState = {
              accountId: parsed.accountId,
              buckets: {
                zones: { fetchedAt: Number(parsed.fetchedAt ?? 0), items: parsed.zones },
              },
            }
            return diskState
          }
        }
      } catch {
      }
      diskState = null
      return null
    })().finally(() => {
      diskLoadPromise = null
    })
  }
  return diskLoadPromise
}

function scheduleDiskWrite(snapshot: ResourceCacheFile): void {
  const payload = JSON.stringify(snapshot)
  writeChain = writeChain
    .then(async () => {
      await ensureSharedRoot()
      await FileManager.writeAsString(RESOURCE_CACHE_PATH, payload, "utf8")
    })
    .catch(() => {})
}

export async function getCachedResourceList<T>(key: ResourceCacheKey): Promise<T[] | null> {
  const cfg = await loadConfig()
  if (!cfg?.accountId) return null

  const mem = memoryCache.get(memKey(cfg.accountId, key))
  if (mem && mem.items.length > 0) return [...mem.items]

  const disk = await readDiskState()
  if (!disk || disk.accountId !== cfg.accountId) return null
  const entry = disk.buckets[key]
  if (!entry || !Array.isArray(entry.items) || entry.items.length === 0) return null
  return [...entry.items]
}

export async function fetchCachedResourceList<T>(
  key: ResourceCacheKey,
  fetcher: (accountId: string) => Promise<T[]>,
  options?: { force?: boolean },
): Promise<T[]> {
  const cfg = await loadConfig()
  if (!cfg?.accountId) {
    return fetcher("")
  }
  const accountId = cfg.accountId
  const mk = memKey(accountId, key)
  const now = Date.now()

  if (!options?.force) {
    const mem = memoryCache.get(mk)
    if (mem && now - mem.fetchedAt < MEMORY_TTL_MS) {
      return [...mem.items]
    }
    const existing = inFlight.get(mk)
    if (existing) {
      return (await existing).slice()
    }
  }

  const promise = fetcher(accountId)
    .then(async items => {
      const list = Array.isArray(items) ? items : []
      const fetchedAt = Date.now()
      memoryCache.set(mk, { fetchedAt, items: list })
      const currentDisk = await readDiskState()
      const nextBuckets: Partial<Record<ResourceCacheKey, CacheEntry<any>>> =
        currentDisk && currentDisk.accountId === accountId
          ? { ...currentDisk.buckets }
          : {}
      nextBuckets[key] = { fetchedAt, items: list }
      const nextSnapshot: ResourceCacheFile = { accountId, buckets: nextBuckets }
      diskState = nextSnapshot
      scheduleDiskWrite(nextSnapshot)
      return list
    })
    .finally(() => {
      if (inFlight.get(mk) === promise) inFlight.delete(mk)
    })

  inFlight.set(mk, promise)
  return (await promise).slice()
}

export function invalidateResourceCache(
  key?: ResourceCacheKey,
  options?: { clearDisk?: boolean },
): void {
  if (!key) {
    memoryCache.clear()
    inFlight.clear()
    if (options?.clearDisk) {
      diskState = null
      diskLoadPromise = null
      void clearResourceCacheFile()
    }
    return
  }

  for (const mk of Array.from(memoryCache.keys())) {
    if (mk.endsWith(`:${key}`)) memoryCache.delete(mk)
  }
  for (const mk of Array.from(inFlight.keys())) {
    if (mk.endsWith(`:${key}`)) inFlight.delete(mk)
  }
  if (options?.clearDisk && diskState?.buckets[key]) {
    const nextBuckets = { ...diskState.buckets }
    delete nextBuckets[key]
    diskState = { accountId: diskState.accountId, buckets: nextBuckets }
    scheduleDiskWrite(diskState)
  }
}
