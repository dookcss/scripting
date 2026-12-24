import { fetch } from "scripting"
import { loggedFetch } from "./fetch-log"
import { observeOperation, OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import { MUSICU_URL } from "./config"
import { getDeviceId, getQimei36 } from "./device-id"
import { createLogger } from "./logger"
import { ApiError, readMusicuBlock, readResponseCode, registerExpiredRenewHandler, requireRecord } from "./music-rpc"
import { writeCachedNickname } from "./nickname-cache"

const log = createLogger("renew")

const RENEW_THRESHOLD_DAYS = 1

const MUSICKEY_TTL_SECONDS = 259200

const RENEW_BACKOFF_MS = 5 * 60_000

const APP_UA_14 = "QQMusic/14090008 (com.tencent.qqmusic; build:14090008; iOS 17.4.0) Alamofire/5.6.4"

let inflightRenew: Promise<RenewResult> | null = null
let lastFailedAt = 0
let lastFailedResult: RenewResult | null = null
let lastFailedSessionToken = ""

export interface RenewResult {
  ok: boolean

  reason: string

  needRelogin: boolean

  renewed?: boolean
}

interface RenewSnapshot {
  uin: string
  numericUin: number
  musickey: string
  refreshKey: string
  openid: string
  accessToken: string
  refreshToken: string
  unionid: string
  expiresAt: string
  createTime: string
  rawWxUin: string
  validWxUin: string
  storedLoginType: string
  storedWebType: string
  channel: string
  loginType: 1 | 2
  deviceId: string
  qimei36: string
  daysLeft: number
}

function musickeyCreatedAt(jar: CookieJar): number {
  const raw = jar.get("psrf_musickey_createtime") || ""
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function musickeyDaysLeft(jar: CookieJar): number {
  const createdAt = musickeyCreatedAt(jar)
  if (!createdAt) return -1
  const elapsed = Date.now() / 1000 - createdAt
  return (MUSICKEY_TTL_SECONDS - elapsed) / 86400
}

export function isMusicKeyExpired(jar: CookieJar): boolean {
  return musickeyCreatedAt(jar) > 0 && musickeyDaysLeft(jar) <= 0
}

export function hasRenewalCredentials(jar: CookieJar): boolean {
  return Boolean(jar.get("refresh_key") || jar.get("qm_refresh_key"))
}

export function shouldRenew(jar: CookieJar): boolean {
  if (!musickeyCreatedAt(jar)) return false
  return musickeyDaysLeft(jar) <= RENEW_THRESHOLD_DAYS
}

export function getLastRenewResult(sessionToken?: string): RenewResult | null {
  if (!lastFailedResult) return null
  if (sessionToken && lastFailedSessionToken && lastFailedSessionToken !== sessionToken) return null
  return lastFailedResult
}

export function resetRenewBackoff(): void {
  lastFailedAt = 0
  lastFailedResult = null
  lastFailedSessionToken = ""
}

function readRenewSnapshot(jar: CookieJar): RenewSnapshot {
  const uin = jar.uin()
  const numericUin = Number(uin)
  const rawWxUin = (jar.get("wxuin") || "").trim()
  return {
    uin,
    numericUin,
    musickey: jar.get("qm_keyst") || jar.get("qqmusic_key") || "",
    refreshKey: jar.get("refresh_key") || jar.get("qm_refresh_key") || "",
    openid: jar.get("psrf_qqopenid") || "",
    accessToken: jar.get("psrf_qqaccess_token") || "",
    refreshToken: jar.get("psrf_qqrefresh_token") || "",
    unionid: jar.get("psrf_qqunionid") || "",
    expiresAt: (jar.get("psrf_access_token_expiresAt") || "").trim(),
    createTime: (jar.get("psrf_musickey_createtime") || "").trim(),
    rawWxUin,
    validWxUin: rawWxUin && rawWxUin !== "0" ? rawWxUin : uin,
    storedLoginType: (jar.get("tmeLoginType") || "").trim(),
    storedWebType: (jar.get("login_type") || "").trim(),
    channel: jar.loginChannel() || "unknown",
    loginType: jar.tmeLoginType(),
    deviceId: getDeviceId(),
    qimei36: getQimei36(),
    daysLeft: Math.round(musickeyDaysLeft(jar) * 100) / 100,
  }
}

function classifyMusicKeyPrefix(key: string): string {
  if (!key) return "none"
  if (key.startsWith("Q_H_L_")) return "Q_H_L_"
  if (key.startsWith("W_X")) return "W_X"
  return "other"
}

function classifyExpiresAt(raw: string): string {
  if (!raw) return "none"
  const num = Number(raw)
  if (!Number.isFinite(num) || num <= 0) return "other"
  if (num > 1_000_000_000_000) return "epoch_ms"
  if (num > 1_000_000_000) return "epoch_sec"
  return "other"
}

function summarizeRenewContext(snap: RenewSnapshot): Record<string, unknown> {
  return {
    loginType: snap.loginType,
    storedLoginType: snap.storedLoginType || "empty",
    storedWebType: snap.storedWebType || "empty",
    channel: snap.channel,
    musickeyKind: classifyMusicKeyPrefix(snap.musickey),
    musickeyLen: snap.musickey.length,
    refreshKeyLen: snap.refreshKey.length,
    refreshTokenLen: snap.refreshToken.length,
    accessTokenLen: snap.accessToken.length,
    openidLen: snap.openid.length,
    unionidLen: snap.unionid.length,
    wxuinFlag: snap.rawWxUin === "" ? "empty" : snap.rawWxUin === "0" ? "zero" : "set",
    expiredAtLen: snap.expiresAt.length,
    expiredAtKind: classifyExpiresAt(snap.expiresAt),
    createTimeFlag: Boolean(snap.createTime),
    deviceIdLen: snap.deviceId.length,
    qimei36Len: snap.qimei36.length,
    daysLeft: snap.daysLeft,
  }
}

function buildRenewCookie(snap: RenewSnapshot, loginType: 1 | 2): string {
  return [
    `uin=${snap.uin}`,
    `qqmusic_uin=${snap.uin}`,
    `qm_str_musicid=${snap.uin}`,
    `musicid=${snap.uin}`,
    loginType === 1 ? `wxuin=${snap.validWxUin}` : "",
    snap.musickey ? `qm_keyst=${snap.musickey}` : "",
    snap.musickey ? `qqmusic_key=${snap.musickey}` : "",
    snap.musickey ? `musickey=${snap.musickey}` : "",
    snap.openid ? `psrf_qqopenid=${snap.openid}` : "",
    snap.refreshToken ? `psrf_qqrefresh_token=${snap.refreshToken}` : "",
    snap.accessToken ? `psrf_qqaccess_token=${snap.accessToken}` : "",
    snap.unionid ? `psrf_qqunionid=${snap.unionid}` : "",
    snap.expiresAt ? `psrf_access_token_expiresAt=${snap.expiresAt}` : "",
    snap.refreshKey ? `qm_refresh_key=${snap.refreshKey}` : "",
    snap.refreshKey ? `refresh_key=${snap.refreshKey}` : "",
    snap.createTime ? `psrf_musickey_createtime=${snap.createTime}` : "",
    `tmeLoginType=${loginType}`,
  ]
    .filter(Boolean)
    .join("; ")
}

function buildCleanRenewParam(snap: RenewSnapshot, loginType: 1 | 2): Record<string, unknown> {
  const param: Record<string, unknown> = {
    musicid: Number.isFinite(snap.numericUin) && snap.numericUin > 0 ? snap.numericUin : snap.uin,
    musickey: snap.musickey,
    refresh_key: snap.refreshKey,
    loginMode: loginType,
  }
  if (snap.refreshToken) param.refresh_token = snap.refreshToken
  if (snap.openid) param.openid = snap.openid
  if (snap.accessToken) param.access_token = snap.accessToken

  return param
}

function buildMobileRenewComm(snap: RenewSnapshot, loginType: number, cv = 14090008): Record<string, unknown> {
  return {
    ct: 11,
    cv,
    v: cv,
    chid: "10003505",
    os_ver: "17.4.0",
    phonetype: "iPhone15,2",
    tmeAppID: "qqmusic",
    nettype: "NETWORK_WIFI",
    udid: snap.deviceId,
    OpenUDID: snap.deviceId,
    OpenUDID2: snap.deviceId,
    QIMEI36: snap.qimei36,
    uin: snap.uin,
    qq: snap.uin,
    authst: snap.musickey,
    tmeLoginType: loginType,
  }
}

function readShortServerMsg(obj: Record<string, unknown> | null): string {
  if (!obj) return ""
  for (const field of ["msg", "message", "err_msg", "errmsg"]) {
    const value = obj[field]
    if (typeof value === "string" && value.trim()) {
      const text = value.trim()
      return text.length > 120 ? `${text.slice(0, 120)}…` : text
    }
  }
  return ""
}

function applyRenewResponseData(
  jar: CookieJar,
  data: Record<string, unknown>,
  loginType: 1 | 2,
): { saved: boolean; newRefreshKeyFlag: boolean } {
  const musickeyNew = typeof data.musickey === "string" ? data.musickey : ""
  jar.set("qm_keyst", musickeyNew, ".qq.com")
  jar.set("qqmusic_key", musickeyNew, ".qq.com")

  if (musickeyNew.startsWith("W_X")) {
    jar.set("tmeLoginType", "1", ".qq.com")
  } else if (musickeyNew.startsWith("Q_H_L_")) {
    jar.set("tmeLoginType", "2", ".qq.com")
  }

  const newCreateTime = String(data.musickeyCreateTime ?? Math.floor(Date.now() / 1000))
  if (newCreateTime) jar.set("psrf_musickey_createtime", newCreateTime, ".qq.com")

  const newRefreshKey = String(data.refresh_key ?? "")
  if (newRefreshKey) {
    jar.set("refresh_key", newRefreshKey, ".qq.com")
    jar.set("qm_refresh_key", newRefreshKey, ".qq.com")
  }

  const newAccess = String(data.access_token ?? "")
  if (newAccess) jar.set("psrf_qqaccess_token", newAccess, ".qq.com")

  const newRefresh = String(data.refresh_token ?? "")
  if (newRefresh) jar.set("psrf_qqrefresh_token", newRefresh, ".qq.com")

  const newExpiredAt = String(data.expired_at ?? "")
  if (newExpiredAt) jar.set("psrf_access_token_expiresAt", newExpiredAt, ".qq.com")

  const newEncryptUin = String(data.encryptUin ?? "")
  if (newEncryptUin) jar.set("euin", newEncryptUin, ".qq.com")

  if (!jar.save()) return { saved: false, newRefreshKeyFlag: Boolean(newRefreshKey) }
  const newNick = typeof data.nick === "string" ? data.nick.trim() : ""
  if (newNick) writeCachedNickname(jar.uin(), newNick)
  resetRenewBackoff()
  log.event("info", "renew.succeeded", {
    loginType,
    newRefreshKeyFlag: Boolean(newRefreshKey),
  })
  return { saved: true, newRefreshKeyFlag: Boolean(newRefreshKey) }
}

export const renewMusicKey = observeOperation(
  "ck-renew",
  "renewMusicKey",
  async function renewMusicKey(diagnostic: OperationLog, jar: CookieJar): Promise<RenewResult> {
    if (!jar.isCurrentSession()) return { ok: false, reason: "会话已变化，请重新登录", needRelogin: true }
    const snap = readRenewSnapshot(jar)
    if (!snap.uin) {
      return { ok: false, reason: "没有账号信息", needRelogin: true }
    }

    const expired = isMusicKeyExpired(jar)

    if (!snap.refreshKey && (expired || !snap.musickey)) {
      log.info("缺少 refresh_key 且密钥已失效，需要重新扫码")
      return {
        ok: false,
        reason: "当前登录方式未下发自动续期凭据，请使用「通用扫码」重新登录以支持自动续期。",
        needRelogin: true,
      }
    }

    const cookie = buildRenewCookie(snap, snap.loginType)
    const body = {
      comm: buildMobileRenewComm(snap, snap.loginType),
      request: {
        module: "music.login.LoginServer",
        method: "Login",
        param: buildCleanRenewParam(snap, snap.loginType),
      },
    }

    let rootCode: number | null = null
    let blockCode: number | null = null
    let serverMsg = ""
    let targetKey = "request"

    try {
      const res = await loggedFetch(() => fetch(MUSICU_URL, {
        method: "POST",
        headers: {
          Accept: "application/json,text/plain,*/*",
          "Content-Type": "application/json; charset=UTF-8",
          Origin: "https://y.qq.com",
          Referer: "https://y.qq.com/",
          "User-Agent": APP_UA_14,
          Cookie: cookie,
        },
        body: JSON.stringify(body),
        timeout: 20,
      }), { traceId: diagnostic.id, endpoint: MUSICU_URL, method: "POST" })

      if (!res.ok) return { ok: false, reason: `续期请求失败（HTTP ${res.status}）`, needRelogin: false }
      const text = await res.text()
      let parsed: unknown = null
      try {
        parsed = JSON.parse(text)
      } catch (_) {
        log.warn(`续期响应非 JSON（${text.length} 字符）`)
        return { ok: false, reason: "续期响应无法解析", needRelogin: false }
      }

      const root = requireRecord(parsed, "续期响应")
      rootCode = readResponseCode(root.code)
      targetKey = root.request !== undefined ? "request" : root.req !== undefined ? "req" : "req_0"
      const rawBlock = root[targetKey]
      const blockObj = rawBlock && typeof rawBlock === "object" && !Array.isArray(rawBlock)
        ? (rawBlock as Record<string, unknown>)
        : null
      if (blockObj) {
        blockCode = readResponseCode(blockObj.code)
        serverMsg = readShortServerMsg(blockObj) || readShortServerMsg(root)
        if (blockCode !== null && blockCode !== 0) {
          throw new ApiError(`续期业务返回 code=${blockCode}`, blockCode)
        }
      }
      const data = readMusicuBlock(root, targetKey)
      if (!jar.isCurrentSession()) return { ok: false, reason: "会话已变化，请重新登录", needRelogin: true }

      const musickeyNew = typeof data.musickey === "string" ? data.musickey : ""
      if (!musickeyNew) {
        log.event("warn", "renew.missing_musickey", {
          ...summarizeRenewContext(snap),
          dataFields: Object.keys(data),
        })
        return { ok: false, reason: "续期未返回新凭据", needRelogin: false }
      }

      const applied = applyRenewResponseData(jar, data, snap.loginType)
      if (!applied.saved) return { ok: false, reason: "凭据版本已变化，请刷新后重试", needRelogin: false }
      return { ok: true, reason: "凭据已自动续期（有效期重置为 3 天）", needRelogin: false, renewed: true }
    } catch (error) {
      log.event("warn", "renew.rejected_detail", {
        ...summarizeRenewContext(snap),
        targetKey,
        rootCode,
        blockCode,
        serverMsg: serverMsg || undefined,
        error,
      })
      if (error instanceof ApiError) {
        if (error.code === 20279) {
          return {
            ok: false,
            reason: "登录设备数已达上限（20279），请在 QQ 音乐 App 移除旧设备后重新扫码。",
            needRelogin: true,
          }
        }
        const needRelogin = error.code === 1000 || error.code === 10006
        const reason = error.code === 1000
          ? (snap.refreshKey
            ? "续期凭据已失效（code=1000），请重新扫码登录。"
            : "当前登录方式不支持静默续期（code=1000），请使用「通用扫码」重新登录。")
          : error.code === 10006
            ? (snap.refreshKey
              ? "续期参数或凭据被拒（code=10006），请重新扫码登录。"
              : "当前登录方式不支持静默续期（code=10006），请使用「通用扫码」重新登录。")
            : `续期被拒（code=${error.code}）`
        return { ok: false, reason, needRelogin }
      }
      return { ok: false, reason: "网络异常，稍后重试", needRelogin: false }
    }
  },
)

export async function ensureFreshSession(
  jar: CookieJar = CookieJar.load(),
  options: { force?: boolean } = {},
): Promise<RenewResult> {
  const force = Boolean(options.force)
  if (!force && !shouldRenew(jar)) {
    return { ok: true, reason: "凭据仍在有效期内", needRelogin: false, renewed: false }
  }
  if (inflightRenew) {
    return inflightRenew
  }
  if (!force && lastFailedResult && lastFailedSessionToken === jar.sessionToken && Date.now() - lastFailedAt < RENEW_BACKOFF_MS) {
    return lastFailedResult
  }

  const task = renewMusicKey(jar)
    .then(result => {
      if (result.ok) {
        resetRenewBackoff()
      } else {
        lastFailedAt = Date.now()
        lastFailedResult = result
        lastFailedSessionToken = jar.sessionToken
      }
      return result
    })
    .finally(() => {
      if (inflightRenew === task) inflightRenew = null
    })

  inflightRenew = task
  return task
}

registerExpiredRenewHandler(async jar => {
  if (!hasRenewalCredentials(jar)) return false
  const result = await ensureFreshSession(jar, { force: false })
  if (result.ok && result.renewed) return true
  if (!result.ok) return false

  if (lastFailedResult && lastFailedSessionToken === jar.sessionToken && Date.now() - lastFailedAt < RENEW_BACKOFF_MS) return false
  const forced = await ensureFreshSession(jar, { force: true })
  return forced.ok && Boolean(forced.renewed)
})
