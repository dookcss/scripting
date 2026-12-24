import { STORAGE_KEY_COOKIE } from "./config"
import { createLogger } from "./logger"
import { paths } from "./paths"
import type { CookieEntry } from "./cookie"

const log = createLogger("session-store")
const KEYCHAIN_OPTIONS = { synchronizable: false, accessibility: "first_unlock_this_device" as const }
const INITIAL_SESSION = "initial"
const CREDENTIAL_VERSION_KEY = "$credentials"
const CREDENTIAL_FIELDS = new Set([
  "qqmusic_key", "qm_keyst", "psrf_musickey_createtime", "euin", "login_type",
  "tmeLoginType", "wxuin", "qm_login_channel",
  "refresh_key", "qm_refresh_key", "psrf_qqaccess_token", "psrf_qqrefresh_token",
  "psrf_qqopenid", "psrf_qqunionid", "psrf_access_token_expiresAt",
])

function versionKey(name: string): string {
  return CREDENTIAL_FIELDS.has(name) ? CREDENTIAL_VERSION_KEY : name
}

const DISPLAY_TOKEN_TTL_MS = 100
const SESSION_READ_CACHE_TTL_MS = 50
const SESSION_FAILURE_BACKOFF_MS = 200
let displayToken: { token: string; checkedAt: number } | null = null
let replayCache: { signature: string; snapshot: SessionSnapshot } | null = null
let sessionReadCache: { snapshot: SessionSnapshot; loadedAt: number } | null = null
let sessionFailureCache: { failedAt: number } | null = null
let dirEnsured = false
let legacyChecked = false
const knownEvents = new Map<string, SessionEvent>()

interface SessionEvent {
  id: string
  order: number
  session: string
  kind: "reset" | "patch"
}

interface CookiePatch {
  entry: CookieEntry
  expected: string | null
}

export interface SessionDerivedCache {
  readonly entryMap: ReadonlyMap<string, CookieEntry>
  readonly header: string
  readonly uin: string
  readonly freshUin: string
}

export interface SessionSnapshot {
  token: string
  entries: CookieEntry[]
  versions: Map<string, string>
  derived?: SessionDerivedCache
}

function extractUinFromMap(entryMap: ReadonlyMap<string, CookieEntry>, keys: readonly string[]): string {
  for (const name of keys) {
    const raw = entryMap.get(name)?.value
    if (!raw) continue
    const digits = raw.replace(/\D/g, "").replace(/^0+/, "")
    if (digits) return digits
  }
  return ""
}

function buildDerivedCache(entries: readonly CookieEntry[]): SessionDerivedCache {
  const entryMap = new Map<string, CookieEntry>()
  const headerParts: string[] = []
  for (const entry of entries) {
    entryMap.set(entry.name, entry)
    headerParts.push(`${entry.name}=${entry.value}`)
  }
  return {
    entryMap,
    header: headerParts.join("; "),
    uin: extractUinFromMap(entryMap, ["uin", "p_uin", "pt2gguin", "superuin", "qlogin_uid", "wxuin"]),
    freshUin: extractUinFromMap(entryMap, ["pt2gguin", "superuin", "p_uin", "qlogin_uid", "wxuin", "uin"]),
  }
}

function ensureDirectory(): void {
  if (dirEnsured) return
  if (!FileManager.existsSync(paths.sessionDirectory)) {
    FileManager.createDirectorySync(paths.sessionDirectory, true)
  }
  dirEnsured = true
}

function eventPath(id: string): string {
  return `${paths.sessionDirectory}/${id}.json`
}

function publishEvent(event: SessionEvent): void {
  displayToken = null
  replayCache = null
  sessionReadCache = null
  sessionFailureCache = null
  const target = eventPath(event.id)
  const temporary = `${target}.pending`
  FileManager.writeAsStringSync(temporary, JSON.stringify(event))
  try {
    FileManager.renameSync(temporary, target)
  } finally {
    try {
      if (FileManager.existsSync(temporary)) FileManager.removeSync(temporary)
    } catch {
      log.warn("会话临时文件清理失败，已提交记录不回滚")
    }
  }
}

function payloadKey(id: string): string {
  return `qqmusic.session.${id}`
}

function readEvents(): SessionEvent[] {
  ensureDirectory()
  const events: SessionEvent[] = []
  let names: string[]
  try {
    names = FileManager.readDirectorySync(paths.sessionDirectory)
  } catch (error) {
    dirEnsured = false
    throw error
  }
  for (const name of names) {
    if (!/^[a-z0-9-]+\.json$/.test(name)) continue
    const cached = knownEvents.get(name)
    if (cached) { events.push(cached); continue }
    try {
      const event = JSON.parse(FileManager.readAsStringSync(`${paths.sessionDirectory}/${name}`)) as SessionEvent
      if (event.id === name.slice(0, -5) && typeof event.session === "string"
        && Number.isSafeInteger(event.order) && event.order >= 0
        && (event.kind === "reset" || event.kind === "patch")) {
        events.push(event)
        knownEvents.set(name, event)
      } else { throw new Error("会话元数据格式无效") }
    } catch (error) {
      log.warn("会话元数据读取失败，拒绝恢复会话")
      throw new Error("会话元数据损坏，请重新登录")
    }
  }
  return events.sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
}

function nextEvent(events: SessionEvent[], kind: SessionEvent["kind"], session: string): SessionEvent {
  const order = (events[events.length - 1]?.order ?? 0) + 1
  const id = `${order.toString(36)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return { id, order, kind, session: kind === "reset" ? id : session }
}

function currentToken(events: SessionEvent[]): string {
  return events.filter(event => event.kind === "reset").pop()?.id ?? INITIAL_SESSION
}

function validEntry(entry: unknown): entry is CookieEntry {
  if (!entry || typeof entry !== "object") return false
  const item = entry as CookieEntry
  return typeof item.name === "string" && item.name.length > 0
    && typeof item.value === "string" && typeof item.domain === "string"
}

function replay(events: SessionEvent[]): SessionSnapshot {
  const token = currentToken(events)
  const signature = events.map(event => event.id).join("|")
  if (replayCache?.signature === signature) return cloneSnapshot(replayCache.snapshot)
  const entries = new Map<string, CookieEntry>()
  const versions = new Map<string, string>()
  const lineages = new Map<string, Map<string, number>>()
  const depths = new Map<string, number>()
  for (const event of events) {
    if (event.kind !== "patch" || event.session !== token) continue
    const raw = Keychain.get(payloadKey(event.id), KEYCHAIN_OPTIONS)
    if (!raw) throw new Error("安全会话不可访问，请在原脚本中重新登录")
    let patches: unknown
    try { patches = JSON.parse(raw) } catch { throw new Error("安全会话格式无效") }
    if (!Array.isArray(patches)) throw new Error("安全会话格式无效")
    const groups = new Map<string, CookiePatch[]>()
    for (const patch of patches as CookiePatch[]) {
      if (!validEntry(patch?.entry) || (patch.expected !== null && typeof patch.expected !== "string")) {
        throw new Error("安全会话变更格式无效")
      }
      const key = versionKey(patch.entry.name)
      let list = groups.get(key)
      if (!list) {
        list = []
        groups.set(key, list)
      }
      list.push(patch)
    }
    for (const [key, changes] of groups) {
      const expected = changes[0].expected
      if (changes.some(change => change.expected !== expected)) throw new Error("安全会话版本格式无效")
      const lineage = lineages.get(key) ?? new Map<string, number>()
      const parentDepth = expected === null ? 0 : lineage.get(expected)
      if (parentDepth === undefined) continue
      const depth = parentDepth + 1
      lineage.set(event.id, depth)
      lineages.set(key, lineage)

      if (depth < (depths.get(key) ?? 0)) continue
      if (key === CREDENTIAL_VERSION_KEY) {
        for (const name of CREDENTIAL_FIELDS) entries.delete(name)
      }
      for (const change of changes) entries.set(change.entry.name, { ...change.entry })
      versions.set(key, event.id)
      depths.set(key, depth)
    }
  }
  const entriesList = [...entries.values()]
  const snapshot: SessionSnapshot = {
    token,
    entries: entriesList,
    versions,
    derived: buildDerivedCache(entriesList),
  }
  replayCache = { signature, snapshot }
  return snapshot
}

function cloneSnapshot(snapshot: SessionSnapshot): SessionSnapshot {
  return {
    token: snapshot.token,
    entries: snapshot.entries.map(entry => ({ ...entry })),
    versions: new Map(snapshot.versions),
    ...(snapshot.derived ? { derived: snapshot.derived } : {}),
  }
}

function publishPatch(event: SessionEvent, patches: CookiePatch[]): void {
  if (!Keychain.set(payloadKey(event.id), JSON.stringify(patches), KEYCHAIN_OPTIONS)) {
    throw new Error("无法安全保存登录凭据")
  }
  try {
    publishEvent(event)
  } catch (error) {
    try {

      if (!FileManager.existsSync(eventPath(event.id))) Keychain.remove(payloadKey(event.id), KEYCHAIN_OPTIONS)
    } catch {
      log.warn("会话提交状态不可确认，安全记录已保留")
    }
    throw error
  }
}

function migrateLegacy(events: SessionEvent[]): SessionEvent[] {
  if (legacyChecked) return events
  const legacy = Storage.get<string>(STORAGE_KEY_COOKIE)
  if (!legacy) {
    legacyChecked = true
    return events
  }

  if (!events.length) {
    let decoded: unknown
    try { decoded = JSON.parse(legacy) } catch { throw new Error("旧登录凭据格式无效") }
    if (!Array.isArray(decoded)) throw new Error("旧登录凭据格式无效")
    const patches = decoded.filter(validEntry).map(entry => ({ entry, expected: null }))
    if (patches.length) publishPatch(nextEvent(events, "patch", INITIAL_SESSION), patches)
    events = readEvents()
    replay(events)
  }
  if (currentToken(events) === INITIAL_SESSION) replay(events)
  Storage.remove(STORAGE_KEY_COOKIE)
  legacyChecked = true
  return events
}

export function readSessionShared(): SessionSnapshot {
  const now = Date.now()
  if (sessionReadCache && now - sessionReadCache.loadedAt < SESSION_READ_CACHE_TTL_MS) {
    return sessionReadCache.snapshot
  }
  const snapshot = replay(migrateLegacy(readEvents()))
  displayToken = { token: snapshot.token, checkedAt: now }
  sessionReadCache = { snapshot, loadedAt: now }
  return snapshot
}

export function readSession(): SessionSnapshot {
  return cloneSnapshot(readSessionShared())
}

export function isSessionCurrent(token: string): boolean {
  try {
    const current = currentToken(readEvents())
    displayToken = { token: current, checkedAt: Date.now() }
    return current === token
  } catch { return false }
}

function extractActiveKey(snapshot: SessionSnapshot): string {
  const entryMap = snapshot.derived?.entryMap ?? new Map(snapshot.entries.map(entry => [entry.name, entry]))
  return `${snapshot.token}:${extractUinFromMap(entryMap, ["uin", "p_uin", "pt2gguin", "superuin", "qlogin_uid", "wxuin"])}`
}

export function getDisplaySessionKey(): string {
  const now = Date.now()
  if (sessionReadCache && now - sessionReadCache.loadedAt < SESSION_READ_CACHE_TTL_MS) {
    return extractActiveKey(sessionReadCache.snapshot)
  }
  if (sessionFailureCache && now - sessionFailureCache.failedAt < SESSION_FAILURE_BACKOFF_MS) {
    return "unavailable:"
  }
  if (displayToken && now - displayToken.checkedAt < DISPLAY_TOKEN_TTL_MS && replayCache) {
    const token = currentTokenFromCache(replayCache.snapshot, displayToken.token)
    if (token) return token
  }
  try {
    const snapshot = readSessionShared()
    sessionFailureCache = null
    return extractActiveKey(snapshot)
  } catch {
    sessionFailureCache = { failedAt: Date.now() }
    return "unavailable:"
  }
}

function currentTokenFromCache(snapshot: SessionSnapshot, token: string): string | null {
  if (snapshot.token !== token) return null
  return extractActiveKey(snapshot)
}

export function isDisplaySessionCurrent(token: string): boolean {
  if (displayToken && Date.now() - displayToken.checkedAt < DISPLAY_TOKEN_TTL_MS) return displayToken.token === token
  return isSessionCurrent(token)
}

export function saveSession(base: SessionSnapshot, changed: CookieEntry[]): SessionSnapshot | null {
  sessionReadCache = null
  const events = readEvents()
  if (currentToken(events) !== base.token) return null

  if (!changed.length) {
    const current = replay(events)
    return (base.versions.get(CREDENTIAL_VERSION_KEY) ?? null) === (current.versions.get(CREDENTIAL_VERSION_KEY) ?? null)
      ? cloneSnapshot(base) : null
  }
  const current = replay(events)
  const candidates = new Map(changed.filter(validEntry).map(entry => [entry.name, entry]))
  if ([...candidates.keys()].some(name => CREDENTIAL_FIELDS.has(name))) {
    for (const entry of base.entries) {
      if (CREDENTIAL_FIELDS.has(entry.name) && !candidates.has(entry.name)) candidates.set(entry.name, entry)
    }
  }
  const patches = [...candidates.values()].filter(entry => {
    const key = versionKey(entry.name)
    return (base.versions.get(key) ?? null) === (current.versions.get(key) ?? null)
  }).map(entry => ({ entry, expected: base.versions.get(versionKey(entry.name)) ?? null }))
  if (!patches.length) return null
  const event = nextEvent(events, "patch", base.token)
  publishPatch(event, patches)
  const updated = replay(readEvents())
  if (updated.token !== base.token) return null
  const accepted = new Set(patches.map(patch => versionKey(patch.entry.name))
    .filter(key => updated.versions.get(key) === event.id))
  const entries = new Map(base.entries.map(entry => [entry.name, { ...entry }]))
  const versions = new Map(base.versions)
  for (const entry of updated.entries) {
    const key = versionKey(entry.name)
    if (!accepted.has(key)) continue
    entries.set(entry.name, { ...entry })
    versions.set(key, event.id)
  }
  const entriesList = [...entries.values()]
  return { token: base.token, entries: entriesList, versions, derived: buildDerivedCache(entriesList) }
}

export function resetSession(): SessionSnapshot {
  const events = readEvents()
  const event = nextEvent(events, "reset", "")
  publishEvent(event)
  Storage.remove(STORAGE_KEY_COOKIE)
  for (const previous of events) {
    if (previous.kind !== "patch") continue
    try { Keychain.remove(payloadKey(previous.id), KEYCHAIN_OPTIONS) } catch {
      log.warn("旧安全票据清理失败，reset屏障仍已生效")
    }
  }
  return { token: event.id, entries: [], versions: new Map() }
}
