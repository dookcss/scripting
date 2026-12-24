import { fetch } from "scripting"
import { MUSICU_URL, UA_DESKTOP } from "./config"
import { CookieJar } from "./cookie"
import { getDeviceId, getQimei36 } from "./device-id"
import { loggedFetch } from "./fetch-log"
import { createLogger } from "./logger"
import { ApiError, readMusicuBlock, readResponseCode, requireRecord } from "./music-rpc"
import { writeCachedNickname } from "./nickname-cache"
import { observeOperation, OperationLog } from "./operation-log"
import { DEVICE_LIMIT_MESSAGE } from "./app-qr-login"

const log = createLogger("wx-qr")

const WX_APPID = "wx48db31d50e334801"
const WX_REDIRECT_URI = "https://y.qq.com/portal/wx_redirect.html?login_type=2&surl=https%3A%2F%2Fy.qq.com%2F"
const WX_QR_TTL_MS = 240_000
const APP_UA = "QQMusic/14090008 (com.tencent.qqmusic; build:14090008; iOS 17.4.0) Alamofire/5.6.4"

export interface WxQrSession {
  uuid: string
  imageBase64: string
  createdAt: number
}

export type WxQrPollStatus = "waiting" | "scanned" | "confirmed" | "refused" | "expired" | "unknown"

export interface WxQrPollResult {
  status: WxQrPollStatus
  code: string
  errcode: number
}

export function isWxQrStale(session: WxQrSession): boolean {
  return Date.now() - session.createdAt > WX_QR_TTL_MS
}

export const fetchWxQrCode = observeOperation(
  "wx-qr",
  "fetchWxQrCode",
  async function fetchWxQrCode(diagnostic: OperationLog): Promise<WxQrSession | null> {
    const authUrl =
      `https://open.weixin.qq.com/connect/qrconnect?` +
      new URLSearchParams({
        appid: WX_APPID,
        redirect_uri: WX_REDIRECT_URI,
        response_type: "code",
        scope: "snsapi_login",
        state: "STATE",
      }).toString()

    try {
      const pageRes = await loggedFetch(() => fetch(authUrl, {
        headers: {
          "User-Agent": UA_DESKTOP,
          Referer: "https://y.qq.com/",
        },
        timeout: 20,
      }), { traceId: diagnostic.id, endpoint: authUrl })

      if (!pageRes.ok) {
        log.warn(`微信 qrconnect 状态码 ${pageRes.status}`)
        return null
      }
      const html = await pageRes.text()
      const match = html.match(/\/connect\/qrcode\/([A-Za-z0-9_-]+)/)
      if (!match || !match[1]) {
        log.warn("未在微信登录页提取到二维码 UUID")
        return null
      }
      const uuid = match[1]
      const qrUrl = `https://open.weixin.qq.com/connect/qrcode/${uuid}`

      const imgRes = await loggedFetch(() => fetch(qrUrl, {
        headers: {
          "User-Agent": UA_DESKTOP,
          Referer: authUrl,
        },
        timeout: 20,
      }), { traceId: diagnostic.id, endpoint: qrUrl })

      if (!imgRes.ok) {
        log.warn(`微信二维码图片状态码 ${imgRes.status}`)
        return null
      }
      const data = await imgRes.data()
      const imageBase64 = data.toBase64String()
      if (!imageBase64) {
        log.warn("微信二维码图片为空")
        return null
      }

      log.event("info", "wx_qr.created", { imageLength: imageBase64.length })
      return { uuid, imageBase64, createdAt: Date.now() }
    } catch (error) {
      log.warn(`获取微信二维码失败：${String(error)}`)
      return null
    }
  },
  { falseIsFailure: true },
)

export async function pollWxQrStatus(uuid: string, lastCode?: number): Promise<WxQrPollResult> {
  const query = new URLSearchParams({
    uuid,
    _: String(Date.now()),
  })
  if (lastCode !== undefined) {
    query.set("last", String(lastCode))
  }
  const url = `https://lp.open.weixin.qq.com/connect/l/qrconnect?${query.toString()}`

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA_DESKTOP,
        Referer: "https://open.weixin.qq.com/",
      },
      timeout: 35,
    })
    if (!res.ok) return { status: "unknown", code: "", errcode: res.status }
    const text = await res.text()
    const errMatch = text.match(/window\.wx_errcode\s*=\s*(\d+)/)
    const codeMatch = text.match(/window\.wx_code\s*=\s*['"]([^'"]*)['"]/)
    const errcode = errMatch ? Number(errMatch[1]) : -1
    const code = codeMatch ? codeMatch[1] : ""

    if (errcode === 408) return { status: "waiting", code: "", errcode }
    if (errcode === 404) return { status: "scanned", code: "", errcode }
    if (errcode === 405 && code) return { status: "confirmed", code, errcode }
    if (errcode === 403) return { status: "refused", code: "", errcode }
    if (errcode === 402) return { status: "expired", code: "", errcode }
    return { status: "unknown", code, errcode }
  } catch (error) {
    log.warn(`微信扫码轮询异常：${String(error)}`)
    return { status: "unknown", code: "", errcode: -1 }
  }
}

export interface WxExchangeResult {
  ok: boolean
  code: number
  reason: string
  hasRefreshKey: boolean
}

export const exchangeWxMusicKey = observeOperation(
  "wx-qr",
  "exchangeWxMusicKey",
  async function exchangeWxMusicKey(
    diagnostic: OperationLog,
    code: string,
    jar: CookieJar,
  ): Promise<WxExchangeResult> {
    if (!jar.isCurrentSession()) {
      return { ok: false, code: -2, reason: "会话已变化，请重新登录", hasRefreshKey: false }
    }

    const deviceId = getDeviceId()
    const qimei36 = getQimei36()
    const body = {
      comm: {
        ct: 11,
        cv: 14090008,
        v: 14090008,
        chid: "10003505",
        tmeAppID: "qqmusic",
        tmeLoginType: "1",
        OpenUDID: deviceId,
        OpenUDID2: deviceId,
        udid: deviceId,
        QIMEI36: qimei36,
      },
      req_0: {
        module: "music.login.LoginServer",
        method: "Login",
        param: {
          code,
          strAppid: WX_APPID,
        },
      },
    }

    try {
      const res = await loggedFetch(() => fetch(MUSICU_URL, {
        method: "POST",
        headers: {
          Accept: "application/json,text/plain,*/*",
          "Content-Type": "application/json; charset=UTF-8",
          Origin: "https://y.qq.com",
          Referer: "https://y.qq.com/",
          "User-Agent": APP_UA,
        },
        body: JSON.stringify(body),
        timeout: 20,
      }), { traceId: diagnostic.id, endpoint: MUSICU_URL, method: "POST" })

      if (!res.ok) {
        return { ok: false, code: res.status, reason: `微信换票失败（HTTP ${res.status}）`, hasRefreshKey: false }
      }

      const text = await res.text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        return { ok: false, code: -1, reason: "微信换票响应无法解析", hasRefreshKey: false }
      }

      const root = requireRecord(parsed, "微信换票响应")
      const block = root.req_0 ?? root.req ?? root.request
      if (block && typeof block === "object" && !Array.isArray(block)) {
        const blockCode = readResponseCode((block as Record<string, unknown>).code)
        if (blockCode !== null && blockCode !== 0) {
          if (blockCode === 20279) {
            return { ok: false, code: blockCode, reason: DEVICE_LIMIT_MESSAGE, hasRefreshKey: false }
          }
          return { ok: false, code: blockCode, reason: `微信换票被拒（code=${blockCode}）`, hasRefreshKey: false }
        }
      }

      const key = root.req_0 !== undefined ? "req_0" : root.req !== undefined ? "req" : "request"
      const data = readMusicuBlock(root, key)
      if (!jar.isCurrentSession()) {
        return { ok: false, code: -2, reason: "会话已变化，请重新登录", hasRefreshKey: false }
      }

      const musickey = String(data.musickey ?? "")
      if (!musickey) {
        return { ok: false, code: -1, reason: "微信换票未返回音乐密钥", hasRefreshKey: false }
      }

      const finalUin = String(data.str_musicid ?? data.musicid ?? data.wxuin ?? "").replace(/\D/g, "")
      if (finalUin) {
        const rawWxUin = String(data.wxuin ?? "").trim()
        jar.set("uin", finalUin, ".qq.com")
        jar.set("qqmusic_uin", finalUin, ".qq.com")
        jar.set("wxuin", rawWxUin && rawWxUin !== "0" ? rawWxUin : finalUin, ".qq.com")
      }
      jar.set("qm_keyst", musickey, ".qq.com")
      jar.set("qqmusic_key", musickey, ".qq.com")
      jar.set("tmeLoginType", "1", ".qq.com")
      jar.set("login_type", "1", ".qq.com")
      jar.set("qm_login_channel", "wx_qr", ".qq.com")

      const createTime = String(data.musickeyCreateTime ?? Math.floor(Date.now() / 1000))
      if (createTime) jar.set("psrf_musickey_createtime", createTime, ".qq.com")

      const encryptUin = String(data.encryptUin ?? "")
      if (encryptUin) jar.set("euin", encryptUin, ".qq.com")

      const refreshKey = String(data.refresh_key ?? "")
      if (refreshKey) {
        jar.set("refresh_key", refreshKey, ".qq.com")
        jar.set("qm_refresh_key", refreshKey, ".qq.com")
      }

      const refreshToken = String(data.refresh_token ?? "")
      if (refreshToken) jar.set("psrf_qqrefresh_token", refreshToken, ".qq.com")

      const accessToken = String(data.access_token ?? "")
      if (accessToken) jar.set("psrf_qqaccess_token", accessToken, ".qq.com")

      const openid = String(data.openid ?? "")
      if (openid) jar.set("psrf_qqopenid", openid, ".qq.com")

      const unionid = String(data.unionid ?? "")
      if (unionid) jar.set("psrf_qqunionid", unionid, ".qq.com")

      const expiredAt = String(data.expired_at ?? "")
      if (expiredAt) jar.set("psrf_access_token_expiresAt", expiredAt, ".qq.com")

      if (!jar.save()) {
        return { ok: false, code: -2, reason: "凭据保存冲突，请重试", hasRefreshKey: Boolean(refreshKey) }
      }

      const nick = typeof data.nick === "string" ? data.nick.trim() : ""
      if (finalUin && nick) writeCachedNickname(finalUin, nick)

      log.event("info", "wx_qr.login_succeeded", {
        hasRefreshKey: Boolean(refreshKey),
        hasRefreshToken: Boolean(refreshToken),
      })
      return { ok: true, code: 0, reason: "微信登录成功", hasRefreshKey: Boolean(refreshKey) }
    } catch (error) {
      if (error instanceof ApiError) {
        return { ok: false, code: error.code, reason: `微信换票失败（code=${error.code}）`, hasRefreshKey: false }
      }
      log.warn(`微信换票异常：${String(error)}`)
      return { ok: false, code: -1, reason: "微信换票网络异常，请重试", hasRefreshKey: false }
    }
  },
)
