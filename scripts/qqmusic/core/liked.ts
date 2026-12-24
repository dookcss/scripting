import { observeOperation, OperationLog } from "./operation-log"
import { fetchMyPlaylists, fetchPlaylistSongs, isRepeatedPlaylistPage, type PlaylistItem, type SongItem } from "./api"
import { CookieJar } from "./cookie"
import { findLikedPlaylist } from "./liked-playlist"
import { writeFavorite } from "./web-write"
import { createLogger } from "./logger"
import { AccountCacheClock, type CacheTicket } from "./account-cache"

const log = createLogger("liked")

export interface LikedSnapshot {
  mids: Set<string>

  dissid: string
  songCount: number
}

type Listener = () => void

let snapshot: LikedSnapshot | null = null
let loadingPromise: Promise<LikedSnapshot> | null = null
const listeners = new Set<Listener>()
const clock = new AccountCacheClock()
const overrides = new Map<string, boolean>()
const confirmedMids = new Set<string>()
let likedDissid = ""
let pageGeneration = 0
let owner: CacheTicket | null = null
let unauthenticatedToken: string | null = null
let lastError = ""
let lastFailedAt = 0

function resetState(): void {
  snapshot = null
  loadingPromise = null
  likedDissid = ""
  confirmedMids.clear()
  overrides.clear()
  pageGeneration += 1
  unauthenticatedToken = null
  lastError = ""
  lastFailedAt = 0
  owner = null
}

function align(jar: CookieJar): void {
  if (clock.align(jar)) resetState()
  owner = clock.ticket(jar)
}

function notify(): void {
  for (const listener of listeners) {
    try { listener() } catch (error) { log.warn(`喜欢状态回调异常：${String(error)}`) }
  }
}

export function subscribeLiked(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function hasLikedSnapshot(): boolean {
  if (!snapshot) return false
  if (owner && !clock.canDisplay(owner)) return false
  return true
}

export function peekLiked(): LikedSnapshot | null {
  if (owner && !clock.canDisplay(owner)) return null
  return snapshot ? { ...snapshot, mids: new Set(snapshot.mids) } : null
}

export function clearLikedCache(): void {
  clock.invalidate()
  resetState()
  notify()
}

function adoptLikedDissid(dissid: string): void {
  if (!dissid || likedDissid === dissid) return
  if (likedDissid) {
    snapshot = null
    confirmedMids.clear()
    pageGeneration += 1
  }
  likedDissid = dissid
}

export function rememberLikedPlaylist(jar: CookieJar, playlists: readonly PlaylistItem[]): void {
  if (!jar.hasLogin() || !jar.isCurrentSession()) return
  align(jar)
  const selected = findLikedPlaylist(playlists, likedDissid)
  if (!selected || selected.dissid === likedDissid) return
  adoptLikedDissid(selected.dissid)
  notify()
}

export function beginLikedPlaylistRead(
  dissid: string,
  jar: CookieJar,
): ((songs: readonly SongItem[]) => void) | undefined {
  if (!dissid || !jar.hasLogin() || !jar.isCurrentSession()) return
  align(jar)
  const ticket = clock.ticket(jar)
  const generation = pageGeneration

  return songs => {
    if (dissid !== likedDissid || pageGeneration !== generation || !clock.isSessionValid(ticket)) return
    const before = confirmedMids.size
    for (const { mid } of songs) {
      if (mid && overrides.get(mid) !== false) confirmedMids.add(mid)
    }
    if (confirmedMids.size !== before) notify()
  }
}

const LIKED_PAGE_SIZE = 200
const MAX_LIKED_PAGES = 100
const LIKED_RETRY_COOLDOWN_MS = 5_000

async function fetchAllSongs(dissid: string, jar: CookieJar): Promise<LikedSnapshot> {
  const mids = new Set<string>()
  let offset = 0
  let reportedTotal: number | null = null
  let previousSongs: readonly SongItem[] = []

  for (let pageIndex = 0; pageIndex < MAX_LIKED_PAGES; pageIndex++) {
    if (!jar.isCurrentSession()) break
    const page = await fetchPlaylistSongs(dissid, jar, offset, LIKED_PAGE_SIZE)
    const { songs } = page
    reportedTotal ??= page.reportedSongCount
    if (!songs.length) {
      if (reportedTotal !== null && offset < reportedTotal) throw new Error("喜欢歌单分页提前结束，请重试")
      return { mids, dissid, songCount: offset }
    }
    if (isRepeatedPlaylistPage(previousSongs, songs)) throw new Error("喜欢歌单分页重复，请重试")

    offset += songs.length
    for (const { mid } of songs) {
      if (mid) mids.add(mid)
    }
    if (reportedTotal !== null && offset >= reportedTotal) return { mids, dissid, songCount: offset }
    previousSongs = songs
  }

  throw new Error("喜欢歌单读取未完成")
}

export function peekLikedError(): string {
  return lastError
}

export async function ensureLikedLoaded(): Promise<void> {
  try {
    if (owner && clock.canDisplay(owner)) {
      if (snapshot || unauthenticatedToken === owner.sessionToken) return
      if (lastFailedAt && Date.now() - lastFailedAt < LIKED_RETRY_COOLDOWN_MS) return
      if (loadingPromise) {
        await loadingPromise
        return
      }
    }
    await loadLiked()
  } catch (error) {
    log.warn(`收藏状态加载失败：${String(error).slice(0, 80)}`)
  }
}

export function loadLiked(force = false): Promise<LikedSnapshot> {
  const jar = CookieJar.load()
  if (!jar.isCurrentSession()) return Promise.resolve(emptySnapshot())
  align(jar)
  const cached = force ? null : peekLiked()
  if (cached) return Promise.resolve(cached)
  if (!force && unauthenticatedToken === jar.sessionToken) return Promise.resolve(emptySnapshot())
  if (loadingPromise) return loadingPromise
  const ticket = clock.ticket(jar)
  const diagnostic = new OperationLog("liked", "loadLiked", { force })
  const task = Promise.resolve().then(async () => {
    try {
      if (!clock.isSessionValid(ticket)) return emptySnapshot()
      if (!jar.hasLogin()) {
        unauthenticatedToken = jar.sessionToken
        return emptySnapshot()
      }
      unauthenticatedToken = null
      if (force || !likedDissid) {
        const playlists = await fetchMyPlaylists(jar)
        if (!clock.canReadCommit(ticket)) return snapshotForTicket(ticket)
        const selected = findLikedPlaylist(playlists, likedDissid)
        if (!selected) throw new Error("歌单列表里没有「我喜欢」")
        adoptLikedDissid(selected.dissid)
      }

      const dissid = likedDissid
      const generation = pageGeneration
      const complete = await fetchAllSongs(dissid, jar)
      if (pageGeneration !== generation || !clock.canReadCommit(ticket)) return snapshotForTicket(ticket)
      if (force) {
        confirmedMids.clear()
        overrides.clear()
        pageGeneration += 1
      } else {
        for (const [mid, liked] of overrides) applyLikedOverride(complete, mid, liked)
      }
      snapshot = complete
      lastError = ""
      lastFailedAt = 0
      diagnostic.event("info", "completed", { songCount: complete.songCount, uniqueCount: complete.mids.size })
      return snapshotForTicket(ticket)
    } catch (error) {
      if (!clock.isSessionValid(ticket)) return emptySnapshot()
      lastError = String(error).slice(0, 80)
      lastFailedAt = Date.now()
      diagnostic.event("warn", "failed", { error })
      return snapshotForTicket(ticket)
    } finally {
      if (loadingPromise === task) loadingPromise = null
      if (clock.isSessionValid(ticket)) notify()
    }
  })
  loadingPromise = task
  return task
}

function snapshotForTicket(ticket: CacheTicket): LikedSnapshot {
  return (clock.canDisplay(ticket) ? peekLiked() : null) ?? emptySnapshot()
}

function emptySnapshot(): LikedSnapshot {
  return { mids: new Set(), dissid: "", songCount: 0 }
}

export function isLiked(mid: string): boolean {
  if (!mid || (owner && !clock.canDisplay(owner))) return false
  return overrides.get(mid) ?? (confirmedMids.has(mid) || snapshot?.mids.has(mid) === true)
}

function applyLikedOverride(target: LikedSnapshot, mid: string, liked: boolean): void {
  if (target.mids.has(mid) === liked) return
  if (liked) target.mids.add(mid)
  else target.mids.delete(mid)
  target.songCount = Math.max(0, target.songCount + (liked ? 1 : -1))
}

export interface ToggleResult {
  ok: boolean
  liked: boolean

  message: string
}

export const setLiked = observeOperation("liked", "setLiked", async function setLiked(diagnostic: OperationLog, song: SongItem, liked: boolean): Promise<ToggleResult> {
  if (!song.mid) return { ok: false, liked: !liked, message: "缺少歌曲标识" }
  if (!song.songId) return { ok: false, liked: !liked, message: "这首歌缺少数字 id，暂不能收藏" }

  const jar = CookieJar.load()
  if (!jar.hasLogin()) {
    return { ok: false, liked: !liked, message: "需要登录后才能收藏到「我喜欢」" }
  }
  if (!jar.isCurrentSession()) return { ok: false, liked: !liked, message: "会话已变化，请重试" }

  align(jar)
  const ticket = clock.ticket(jar)
  if (!snapshot && !confirmedMids.has(song.mid) && !overrides.has(song.mid)) await loadLiked()
  if (!clock.isSessionValid(ticket)) return { ok: false, liked: !liked, message: "会话已变化，请重试" }
  clock.mutate()
  const result = await writeFavorite(liked ? "AddSonglist" : "DelSonglist", song.songId, jar)
  if (!result.ok) {
    return { ok: false, liked: !liked, message: result.message }
  }

  if (!clock.isSessionValid(ticket)) return { ok: false, liked: !liked, message: "会话已变化，请刷新状态" }
  clock.mutate()
  overrides.set(song.mid, liked)
  if (!liked) confirmedMids.delete(song.mid)
  if (snapshot) applyLikedOverride(snapshot, song.mid, liked)
  notify()

  return { ok: true, liked, message: liked ? "已收藏" : "已取消收藏" }
})
