import { observeOperation, OperationLog } from "./operation-log"
import { fetchPlaylistFanIds, setPlaylistFav } from "./api"
import { CookieJar } from "./cookie"
import { AccountCacheClock, type CacheTicket } from "./account-cache"
import { createLogger } from "./logger"

type Listener = () => void

const state = new Map<string, boolean>()
const listeners = new Set<Listener>()

const changedListeners = new Set<Listener>()

export function subscribePlaylistFavChanged(listener: Listener): () => void {
  changedListeners.add(listener)
  return () => {
    changedListeners.delete(listener)
  }
}

const BATCH_LIMIT = 100
let pending: Promise<void> | null = null
let scheduledFlush: Promise<void> | null = null
let batchGeneration = 0
const queuedDissids = new Set<string>()
const clock = new AccountCacheClock()
const log = createLogger("playlist-fav")
let owner: CacheTicket | null = null

function align(jar: CookieJar): void {
  if (clock.align(jar)) {
    state.clear()
    pending = null
    scheduledFlush = null
    queuedDissids.clear()
    batchGeneration += 1
  }
  owner = clock.ticket(jar)
}

function notify(target = listeners): void {
  for (const listener of target) {
    try { listener() } catch (error) { log.warn(`歌单收藏回调异常：${String(error)}`) }
  }
}

export function subscribePlaylistFav(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isPlaylistFav(dissid: string): boolean {
  return (!owner || clock.canDisplay(owner)) && state.get(dissid) === true
}

export function clearPlaylistFavCache(): void {
  clock.invalidate()
  state.clear()
  pending = null
  scheduledFlush = null
  queuedDissids.clear()
  batchGeneration += 1
  owner = null
  notify()
}

async function flushQueuedDissids(
  jar: CookieJar,
  ticket: CacheTicket,
  generation: number,
): Promise<void> {
  while (queuedDissids.size > 0) {
    if (generation !== batchGeneration || !clock.isSessionValid(ticket)) return
    const batch: string[] = []
    for (const dissid of queuedDissids) {
      queuedDissids.delete(dissid)
      if (dissid && !state.has(dissid)) batch.push(dissid)
      if (batch.length >= BATCH_LIMIT) break
    }
    if (!batch.length) continue

    const diagnostic = new OperationLog("playlist-fav", "loadPlaylistFav", { requestedCount: batch.length })
    const task = Promise.resolve().then(async () => {
      try {
        const favIds = await fetchPlaylistFanIds(batch, jar)
        if (!clock.canReadCommit(ticket)) return
        for (const dissid of batch) state.set(dissid, favIds.has(dissid))
        notify()
        diagnostic.event("debug", "completed", { requestedCount: batch.length, favoriteCount: favIds.size })
      } catch (error) {

        diagnostic.event("warn", "failed", { error })
      } finally {
        if (pending === task) pending = null
      }
    })
    pending = task
    await task
  }
}

export async function loadPlaylistFav(
  dissids: string[],
  jar?: CookieJar,
): Promise<void> {
  let hasMissing = false
  for (const dissid of dissids) {
    if (dissid && !state.has(dissid)) {
      hasMissing = true
      break
    }
  }
  if (!hasMissing && (!owner || clock.canDisplay(owner))) return

  const activeJar = jar ?? CookieJar.load()
  if (!activeJar.isCurrentSession()) return
  align(activeJar)
  const ticket = clock.ticket(activeJar)
  let added = false
  for (const dissid of dissids) {
    if (dissid && !state.has(dissid)) {
      queuedDissids.add(dissid)
      added = true
    }
  }
  if (!added) return

  if (!scheduledFlush) {
    const flushGen = batchGeneration
    const currentFlush = Promise.resolve().then(async () => {
      try {
        if (pending) await pending
        if (flushGen !== batchGeneration || !clock.isSessionValid(ticket)) return
        await flushQueuedDissids(activeJar, ticket, flushGen)
      } finally {
        if (scheduledFlush === currentFlush) scheduledFlush = null
      }
    })
    scheduledFlush = currentFlush
  }

  await scheduledFlush
}

export interface PlaylistFavResult {
  ok: boolean

  fav: boolean
  message: string
}

export const togglePlaylistFav = observeOperation("playlist-fav", "togglePlaylistFav", async function togglePlaylistFav(
  diagnostic: OperationLog,
  dissid: string,
  jar: CookieJar = CookieJar.load(),
  currentFav?: boolean,
): Promise<PlaylistFavResult> {
  if (!jar.isCurrentSession()) return { ok: false, fav: false, message: "会话已变化，请重试" }
  align(jar)
  const ticket = clock.ticket(jar)
  const before = currentFav ?? isPlaylistFav(dissid)
  const target = !before

  clock.mutate()
  const result = await setPlaylistFav(dissid, target, jar)
  if (!result.ok) {
    return { ok: false, fav: before, message: result.message }
  }

  if (!clock.isSessionValid(ticket)) return { ok: false, fav: before, message: "会话已变化，请刷新状态" }
  clock.mutate()
  state.set(dissid, target)
  notify()
  notify(changedListeners)
  return { ok: true, fav: target, message: "" }
})
