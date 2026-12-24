import type { HomeData, RankData } from "./types"
import { logError } from "./logger"

const FEED_CACHE_FILE = "hongguo-feed-cache.json"

interface FeedCacheFile {
  home?: HomeData
  ranks: Record<string, RankData>
}

let memoryCache: FeedCacheFile | null = null

function cachePath(): string {
  return `${FileManager.appGroupDocumentsDirectory}/${FEED_CACHE_FILE}`
}

function readCache(): FeedCacheFile {
  if (memoryCache) return memoryCache

  const path = cachePath()
  if (!FileManager.existsSync(path)) {
    memoryCache = { ranks: {} }
    return memoryCache
  }

  try {
    const parsed = JSON.parse(FileManager.readAsStringSync(path)) as Partial<FeedCacheFile>
    memoryCache = {
      home: parsed.home,
      ranks: parsed.ranks ?? {},
    }
  } catch (error) {
    logError("feed-cache", "读取列表快照失败:", error)
    memoryCache = { ranks: {} }
  }
  return memoryCache
}

function writeCache(cache: FeedCacheFile): void {
  memoryCache = cache
  try {
    FileManager.writeAsStringSync(cachePath(), JSON.stringify(cache))
  } catch (error) {
    logError("feed-cache", "写入列表快照失败:", error)
  }
}

export function loadCachedHome(): HomeData | null {
  return readCache().home ?? null
}

export function saveCachedHome(home: HomeData): void {
  const cache = readCache()
  cache.home = home
  writeCache(cache)
}

export function rankCacheKey(board: string, page: number): string {
  return `${board}:${page}`
}

export function loadCachedRank(board: string, page: number): RankData | null {
  return readCache().ranks[rankCacheKey(board, page)] ?? null
}

export function saveCachedRank(board: string, page: number, rank: RankData): void {
  const cache = readCache()
  cache.ranks[rankCacheKey(board, page)] = rank
  writeCache(cache)
}
