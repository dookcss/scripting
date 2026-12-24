import { musicu, type SongItem } from "./api"
import { CookieJar } from "./cookie"
import { createLogger } from "./logger"
import { observeOperation, OperationLog } from "./operation-log"
import { AccountCacheClock, type CacheTicket } from "./account-cache"
import { readResponseCode } from "./music-rpc"

const log = createLogger("dislike")

const CMD_SINGER = 2
const CMD_SONG = 3
const CMD_STYLE = 4

const WRITE_ID_TYPE = 1

const PAGE_SIZE = 50

const MAX_PAGES = 40

const DISLIKE_RETRY_COOLDOWN_MS = 15_000

export interface DislikeEntry {

  id: string
  name: string
  coverUrl: string

  markedAt: number
}

export interface DislikeSnapshot {

  songIds: Set<string>

  songs: DislikeEntry[]
}

type Listener = () => void
type DislikeMutationListener = (songId: string, disliked: boolean) => void

let snapshot: DislikeSnapshot | null = null
let loadingPromise: Promise<DislikeSnapshot> | null = null
const listeners = new Set<Listener>()
const mutationListeners = new Set<DislikeMutationListener>()
const clock = new AccountCacheClock()
const overrides = new Map<string, boolean>()
let owner: CacheTicket | null = null
let unauthenticatedToken: string | null = null
let lastFailedAt = 0

function align(jar: CookieJar): void {
  if (clock.align(jar)) {
    snapshot = null
    loadingPromise = null
    overrides.clear()
    unauthenticatedToken = null
    lastFailedAt = 0
  }
  owner = clock.ticket(jar)
}

function alignDisplay(): void {
  if (clock.alignDisplay()) {
    snapshot = null
    loadingPromise = null
    overrides.clear()
    unauthenticatedToken = null
    lastFailedAt = 0
    owner = null
  }
}

function notify(): void {
  for (const listener of listeners) {
    try { listener() } catch (error) { log.warn(`不喜欢状态回调异常：${String(error)}`) }
  }
}

function notifyMutation(songId: string, disliked: boolean): void {
  for (const listener of mutationListeners) {
    try { listener(songId, disliked) } catch (error) { log.warn(`不喜欢变更回调异常：${String(error)}`) }
  }
}

export function subscribeDislike(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function subscribeDislikeMutation(listener: DislikeMutationListener): () => void {
  mutationListeners.add(listener)
  return () => {
    mutationListeners.delete(listener)
  }
}

export function hasDislikeSnapshot(): boolean {
  alignDisplay()
  if (!snapshot) return false
  if (owner && !clock.canDisplay(owner)) return false
  return true
}

export function isDislikeInCooldown(): boolean {
  alignDisplay()
  return !hasDislikeSnapshot() && lastFailedAt > 0 && Date.now() - lastFailedAt < DISLIKE_RETRY_COOLDOWN_MS
}

export function peekDislike(): DislikeSnapshot | null {
  if (owner && !clock.canDisplay(owner)) return null
  return snapshot ? { songIds: new Set(snapshot.songIds), songs: snapshot.songs.map(song => ({ ...song })) } : null
}

export function clearDislikeCache(): void {
  clock.invalidate()
  snapshot = null
  loadingPromise = null
  overrides.clear()
  unauthenticatedToken = null
  lastFailedAt = 0
  owner = null
  notify()
}

function normalize(raw: any): DislikeEntry | null {
  const id = String(raw?.ID ?? raw?.id ?? "")
  if (!id) return null
  return {
    id,
    name: String(raw?.Name ?? raw?.name ?? ""),
    coverUrl: String(raw?.Img ?? raw?.img ?? ""),
    markedAt: Number(raw?.Time ?? raw?.time ?? 0) || 0,
  }
}

async function fetchAll(cmd: number, key: "Songs" | "Singers" | "Styles", jar: CookieJar, traceId?: string): Promise<DislikeEntry[]> {
  const out: DislikeEntry[] = []
  const seen = new Set<string>()

  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await musicu<any>(
      "music.feedback.FeedbackBlack",
      "GetDislikeList",
      { Cmd: cmd, Page: page },
      jar,
      traceId,
    )

    const retcode = readResponseCode(data?.Retcode) ?? -1
    if (retcode !== 0) {
      throw new Error(`GetDislikeList 返回 Retcode=${retcode}${data?.Msg ? ` (${data.Msg})` : ""}`)
    }

    const raw = data?.[key]
    if (!Array.isArray(raw)) throw new Error("不喜欢列表格式无效")
    const list: any[] = raw
    if (!list.length) break

    for (const item of list) {
      const entry = normalize(item)

      if (!entry || seen.has(entry.id)) continue
      seen.add(entry.id)
      out.push(entry)
    }

    if (list.length < PAGE_SIZE) break
    if (page === MAX_PAGES) throw new Error("不喜欢列表超出分页上限，未完整读取")
  }

  return out
}

export function ensureDislikeLoaded(): Promise<void> {
  if (hasDislikeSnapshot()) return Promise.resolve()
  if (loadingPromise) return loadingPromise.then(() => undefined)
  if (lastFailedAt > 0 && Date.now() - lastFailedAt < DISLIKE_RETRY_COOLDOWN_MS) {
    return Promise.resolve()
  }
  return loadDislike(false).then(() => undefined)
}

export function loadDislike(force = false): Promise<DislikeSnapshot> {
  if (!force && loadingPromise) return loadingPromise
  const jar = CookieJar.load()
  align(jar)
  if (!force && snapshot) return Promise.resolve(peekDislike()!)
  if (!force && unauthenticatedToken === jar.sessionToken) return Promise.resolve({ songIds: new Set<string>(), songs: [] })
  if (loadingPromise) return loadingPromise
  const ticket = clock.ticket(jar)
  const diagnostic = new OperationLog("dislike", "loadDislike", { force })
  const task = Promise.resolve().then(async () => {
    try {
      if (!jar.hasLogin()) {
        unauthenticatedToken = jar.sessionToken
        lastFailedAt = 0
        return { songIds: new Set<string>(), songs: [] }
      }
      unauthenticatedToken = null
      const songs = await fetchAll(CMD_SONG, "Songs", jar, diagnostic.id)
      lastFailedAt = 0
      if (clock.canReadCommit(ticket)) {
        snapshot = { songIds: new Set(songs.map(entry => entry.id)), songs }
        overrides.clear()
        diagnostic.event("info", "completed", { count: songs.length })
      }
      return peekDislike() ?? { songIds: new Set<string>(), songs: [] }
    } catch (error) {
      if (clock.isSessionValid(ticket)) {
        lastFailedAt = Date.now()
        diagnostic.event("warn", "failed", { error })
      }
      return peekDislike() ?? { songIds: new Set<string>(), songs: [] }
    } finally {
      if (loadingPromise === task) loadingPromise = null
      if (clock.isSessionValid(ticket)) notify()
    }
  })
  loadingPromise = task
  return task
}

export function isDisliked(songId: string | number | undefined | null): boolean {
  if (songId === undefined || songId === null) return false
  alignDisplay()
  if (owner && !clock.canDisplay(owner)) return false
  return overrides.get(String(songId)) ?? snapshot?.songIds.has(String(songId)) ?? false
}

export interface DislikeResult {
  ok: boolean

  disliked: boolean

  message: string
}

export const setDisliked = observeOperation(
  "dislike",
  "setDisliked",
  async function setDisliked(
    diagnostic: OperationLog,
    song: SongItem,
    disliked: boolean,
  ): Promise<DislikeResult> {
    if (!song.songId) {
      return { ok: false, disliked: !disliked, message: "这首歌缺少数字 id，暂不能标记" }
    }

    const jar = CookieJar.load()
    if (!jar.hasLogin()) {
      return { ok: false, disliked: !disliked, message: "需要登录后才能标记不喜欢" }
    }

    align(jar)
    const ticket = clock.ticket(jar)
    if (!snapshot) await loadDislike()
    if (!clock.isSessionValid(ticket)) return { ok: false, disliked: !disliked, message: "会话已变化，请重试" }
    clock.mutate()
    const songId = String(song.songId)
    const method = disliked ? "AddDislike" : "CancelDislike"

    try {
      const data = await musicu<any>(
        "music.feedback.FeedbackBlack",
        method,
        { Songs: [{ ID: songId, IdType: WRITE_ID_TYPE }] },
        jar,
        diagnostic.id,
      )

      const retcode = readResponseCode(data?.Retcode) ?? -1
      if (retcode !== 0) {
        diagnostic.event("warn", "rejected", { retcode, msg: data?.Msg })
        return {
          ok: false,
          disliked: !disliked,
          message: data?.Msg ? `标记失败：${data.Msg}` : `标记失败（Retcode=${retcode}）`,
        }
      }

      if (!clock.isSessionValid(ticket)) return { ok: false, disliked: !disliked, message: "会话已变化，请刷新状态" }
      clock.mutate()
      overrides.set(songId, disliked)
      const current = snapshot ?? { songIds: new Set<string>(), songs: [] }
      const ids = new Set(current.songIds)
      const songs = current.songs.slice()

      if (disliked) {
        ids.add(songId)
        if (!songs.some(entry => entry.id === songId)) {
          songs.unshift({
            id: songId,
            name: song.name || "",
            coverUrl: "",
            markedAt: Math.floor(Date.now() / 1000),
          })
        }
      } else {
        ids.delete(songId)
        const index = songs.findIndex(entry => entry.id === songId)
        if (index >= 0) songs.splice(index, 1)
      }

      if (snapshot) snapshot = { songIds: ids, songs }
      notify()
      notifyMutation(songId, disliked)
      diagnostic.event("info", "completed", { disliked })

      return { ok: true, disliked, message: disliked ? "已标记不喜欢" : "已取消不喜欢" }
    } catch (error) {
      diagnostic.event("warn", "failed", { error })
      log.warn(`${method} 失败：${String(error).slice(0, 80)}`)
      return {
        ok: false,
        disliked: !disliked,
        message: `操作失败：${String(error).slice(0, 40)}`,
      }
    }
  },
)
