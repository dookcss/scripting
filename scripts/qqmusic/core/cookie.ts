import { createLogger } from "./logger"
import { readCachedNickname, writeCachedNickname } from "./nickname-cache"
import {
  isSessionCurrent,
  readSessionShared,
  resetSession,
  saveSession,
  type SessionDerivedCache,
  type SessionSnapshot,
} from "./session-store"

const log = createLogger("session")

export interface CookieEntry {
  name: string
  value: string
  domain: string
}

export class CookieJar {
  private entries: CookieEntry[] = []
  private entryMap = new Map<string, CookieEntry>()
  private ownsEntries = false
  private derived: SessionDerivedCache | null = null
  private changed = new Map<string, CookieEntry>()
  private base: SessionSnapshot

  constructor() {
    try {
      this.base = readSessionShared()
      this.bindShared(this.base)
    } catch (error) {
      log.warn(`安全会话不可用：${String(error).slice(0, 80)}`)
      this.base = { token: "unavailable", entries: [], versions: new Map() }
    }
  }

  private bindShared(snapshot: SessionSnapshot): void {
    this.entries = snapshot.entries
    this.derived = snapshot.derived ?? null
    this.ownsEntries = false
    if (!this.derived) {
      this.forkEntries(snapshot.entries)
    }
  }

  private forkEntries(source: readonly CookieEntry[] = this.entries): void {
    if (this.ownsEntries) return
    this.entries = source.map(entry => ({ ...entry }))
    this.entryMap.clear()
    for (const entry of this.entries) {
      this.entryMap.set(entry.name, entry)
    }
    this.derived = null
    this.ownsEntries = true
  }

  private lookupMap(): ReadonlyMap<string, CookieEntry> {
    return this.derived ? this.derived.entryMap : this.entryMap
  }

  static load(): CookieJar {
    return new CookieJar()
  }

  get sessionToken(): string {
    return this.base.token
  }

  isCurrentSession(): boolean {
    return isSessionCurrent(this.base.token)
  }

  hasChanges(): boolean {
    return this.changed.size > 0
  }

  save(): boolean {
    const changed = [...this.changed.values()]
    const updated = saveSession(this.base, changed)
    if (!updated) {
      log.event("debug", "session.stale_save_discarded")
      return false
    }
    this.base = updated
    this.bindShared(updated)
    this.changed.clear()
    return changed.every(entry => updated.entries.some(current =>
      current.name === entry.name && current.value === entry.value && current.domain === entry.domain,
    ))
  }

  clear(): void {
    this.base = resetSession()
    this.entries = []
    this.entryMap.clear()
    this.derived = null
    this.ownsEntries = true
    this.changed.clear()
    log.event("info", "session.cleared")
  }

  isEmpty(): boolean {
    return this.entries.length === 0
  }

  set(name: string, value: string, domain: string): void {
    const currentMap = this.lookupMap()
    const existing = currentMap.get(name)
    if (existing) {

      if (!value && existing.value) return
      if (existing.value === value && existing.domain === domain) return
      this.forkEntries()
      const ownedExisting = this.entryMap.get(name)!
      const next: CookieEntry = { name, value, domain }
      const idx = this.entries.indexOf(ownedExisting)
      if (idx >= 0) this.entries[idx] = next
      this.entryMap.set(name, next)
      this.changed.set(name, next)
      return
    }
    this.forkEntries()
    const next: CookieEntry = { name, value, domain }
    this.entries.push(next)
    this.entryMap.set(name, next)
    this.changed.set(name, next)
  }

  setIfAbsent(name: string, value: string, domain: string): void {
    if (!value || this.has(name)) return
    this.set(name, value, domain)
  }

  get(name: string): string | undefined {
    return this.lookupMap().get(name)?.value
  }

  has(name: string): boolean {
    return this.lookupMap().has(name)
  }

  absorb(cookies: Array<{ name: string; value: string; domain?: string }>): number {
    let count = 0
    for (const c of cookies) {
      if (!c || !c.name) continue
      this.set(c.name, c.value, c.domain ?? "qq.com")
      count++
    }
    return count
  }

  header(): string {
    if (this.derived) return this.derived.header
    return this.entries.map(e => `${e.name}=${e.value}`).join("; ")
  }

  headerWhere(predicate: (entry: CookieEntry) => boolean): string {
    return this.entries
      .filter(predicate)
      .map(e => `${e.name}=${e.value}`)
      .join("; ")
  }

  list(): CookieEntry[] {
    return this.entries.map(entry => ({ ...entry }))
  }

  names(): string[] {
    return this.entries.map(entry => entry.name)
  }

  hasLogin(): boolean {
    return this.uin() !== "" && Boolean(this.get("qqmusic_key") || this.get("qm_keyst"))
  }

  hasQqSession(): boolean {
    return this.uin() !== "" && (this.has("p_skey") || this.has("skey"))
  }

  uin(): string {
    if (this.derived) return this.derived.uin
    for (const name of ["uin", "p_uin", "pt2gguin", "superuin", "qlogin_uid", "wxuin"]) {
      const raw = this.get(name)
      if (!raw) continue

      const digits = raw.replace(/\D/g, "").replace(/^0+/, "")
      if (digits) return digits
    }
    return ""
  }

  freshUin(): string {
    if (this.derived) return this.derived.freshUin
    for (const name of ["pt2gguin", "superuin", "p_uin", "qlogin_uid", "wxuin", "uin"]) {
      const raw = this.get(name)
      if (!raw) continue

      const digits = raw.replace(/\D/g, "").replace(/^0+/, "")
      if (digits) return digits
    }
    return ""
  }

  nickname(): string {
    const ptnickKey = this.entries.find(e => e.name.startsWith("ptnick_"))
    const raw = ptnickKey?.value || ""
    if (raw) {
      let decoded = raw
      try {

        decoded = /^[0-9a-fA-F]+$/.test(raw)
          ? decodeURIComponent(raw.replace(/(..)/g, "%$1"))
          : decodeURIComponent(raw)
      } catch (_) {
        decoded = raw
      }
      if (decoded.trim()) writeCachedNickname(this.uin(), decoded)
      return decoded
    }
    return readCachedNickname(this.uin())
  }

  tmeLoginType(): 1 | 2 {
    const key = this.get("qm_keyst") || this.get("qqmusic_key") || ""
    if (key.startsWith("W_X")) return 1
    if (key.startsWith("Q_H_L_")) return 2
    const raw = (this.get("tmeLoginType") || "").trim()
    if (raw === "1") return 1
    if (raw === "2") return 2
    const wxuin = (this.get("wxuin") || "").trim()
    if (wxuin && wxuin !== "0") return 1
    return 2
  }

  loginChannel(): string {
    return this.get("qm_login_channel") || ""
  }
}
