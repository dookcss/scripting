import { loggedFetch } from "./fetch-log"
import { fetch } from "scripting"
import { UA_DESKTOP, WEB_BASE } from "./config"
import { createLogger, newTraceId } from "./logger"
import { paths } from "./paths"

const log = createLogger("image")

const IMAGE_TIMEOUT_SECONDS = 15
const MAX_CACHE_ENTRIES = 150
const MAX_CONCURRENT_LOADS = 4

let appIcon: UIImage | null | undefined

export function loadAppIcon(): UIImage | null {
  if (appIcon !== undefined) return appIcon
  try {
    appIcon = UIImage.fromData(FileManager.readAsDataSync(paths.appIcon))
    if (!appIcon) log.warn("应用图标解码失败，已回退默认图标")
  } catch (error) {
    appIcon = null
    log.warn(`应用图标读取失败，已回退默认图标：${String(error)}`)
  }
  return appIcon
}

interface QueuedLoad {
  url: string
  cancelled: boolean
  started: boolean
  start: () => void
  abortQueued: () => void
}

const imageCache = new Map<string, UIImage>()
const pendingRequests = new Map<string, Promise<UIImage | null>>()
const pendingWaiters = new Map<string, number>()
const queuedByUrl = new Map<string, QueuedLoad>()
const loadQueue: QueuedLoad[] = []
let activeLoads = 0
let scrollingPaused = false
let resumeTimer: ReturnType<typeof setTimeout> | null = null

export function setImageLoadsPaused(paused: boolean): void {
  if (resumeTimer !== null) {
    clearTimeout(resumeTimer)
    resumeTimer = null
  }
  if (paused) {
    resumeTimer = setTimeout(() => {
      resumeTimer = null
      scrollingPaused = false
      drainQueue()
    }, 6_000)
  }
  if (scrollingPaused === paused) return
  scrollingPaused = paused
  if (!paused) drainQueue()
}

function rememberInCache(url: string, image: UIImage): void {
  if (imageCache.has(url)) {
    imageCache.delete(url)
  } else if (imageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = imageCache.keys().next().value
    if (oldestKey) imageCache.delete(oldestKey)
  }
  imageCache.set(url, image)
}

function drainQueue(): void {
  while (!scrollingPaused && activeLoads < MAX_CONCURRENT_LOADS && loadQueue.length > 0) {

    const next = loadQueue.pop()!
    if (next.cancelled) continue
    next.started = true
    queuedByUrl.delete(next.url)
    next.start()
  }
}

function scheduleLoad(url: string, run: () => Promise<UIImage | null>): Promise<UIImage | null> {
  return new Promise<UIImage | null>(resolve => {
    const entry: QueuedLoad = {
      url,
      cancelled: false,
      started: false,
      start: () => {
        activeLoads += 1
        run()
          .then(resolve, () => resolve(null))
          .finally(() => {
            activeLoads = Math.max(0, activeLoads - 1)
            drainQueue()
          })
      },
      abortQueued: () => {
        if (entry.started || entry.cancelled) return
        entry.cancelled = true
        queuedByUrl.delete(url)
        pendingRequests.delete(url)
        resolve(null)
      },
    }

    if (!scrollingPaused && activeLoads < MAX_CONCURRENT_LOADS) {
      entry.started = true
      entry.start()
    } else {
      queuedByUrl.set(url, entry)
      loadQueue.push(entry)
    }
  })
}

export function peekRemoteImage(url: string): UIImage | null {
  if (!url) return null
  const cached = imageCache.get(url)
  if (!cached) return null

  imageCache.delete(url)
  imageCache.set(url, cached)
  return cached
}

export function loadRemoteImage(url: string): Promise<UIImage | null> {
  if (!url) return Promise.resolve(null)

  const cached = peekRemoteImage(url)
  if (cached) return Promise.resolve(cached)

  const pending = pendingRequests.get(url)
  if (pending) return pending

  const traceId = newTraceId("image")
  const startedAt = Date.now()
  const task = scheduleLoad(url, async () => {
    try {
      const response = await loggedFetch(() => fetch(url, {
        headers: { "User-Agent": UA_DESKTOP, Referer: `${WEB_BASE}/` },
        timeout: IMAGE_TIMEOUT_SECONDS,
      }), { endpoint: url, traceId })
      if (!response.ok) return null

      const data = await response.data()
      if (!data || data.size === 0) {
        log.event("warn", "image.empty", { traceId, endpoint: url })
        return null
      }

      const decoded = UIImage.fromData(data)

      let image = decoded
      if (decoded && (decoded.width > 720 || decoded.height > 720)) {
        const scale = 720 / Math.max(decoded.width, decoded.height)
        image = decoded.preparingThumbnail({
          width: Math.max(1, Math.round(decoded.width * scale)),
          height: Math.max(1, Math.round(decoded.height * scale)),
        }) ?? decoded
      }
      if (image) rememberInCache(url, image)
      log.event(image ? "debug" : "warn", image ? "image.decoded" : "image.decode_failed", {
        traceId,
        elapsedMs: Date.now() - startedAt,
        endpoint: url,
      })
      return image
    } catch (error) {
      log.event("warn", "image.failed", { traceId, elapsedMs: Date.now() - startedAt, endpoint: url, error })
      return null
    } finally {
      pendingRequests.delete(url)
      pendingWaiters.delete(url)
      queuedByUrl.delete(url)
    }
  })

  pendingRequests.set(url, task)
  return task
}

export function acquireRemoteImage(url: string): { promise: Promise<UIImage | null>; release: () => void } {
  if (!url) return { promise: Promise.resolve(null), release: () => {} }
  const cached = peekRemoteImage(url)
  if (cached) return { promise: Promise.resolve(cached), release: () => {} }

  pendingWaiters.set(url, (pendingWaiters.get(url) ?? 0) + 1)
  let released = false
  const promise = loadRemoteImage(url)
  const release = () => {
    if (released) return
    released = true
    const count = (pendingWaiters.get(url) ?? 0) - 1
    if (count <= 0) {
      pendingWaiters.delete(url)
      queuedByUrl.get(url)?.abortQueued()
    } else {
      pendingWaiters.set(url, count)
    }
  }
  return { promise, release }
}

export function getImageCacheStats(): { count: number; max: number } {
  return { count: imageCache.size, max: MAX_CACHE_ENTRIES }
}

export function clearImageCache(): number {
  const count = imageCache.size
  imageCache.clear()
  return count
}
