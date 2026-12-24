import { fetch } from "scripting"
import { loggedFetch } from "./fetch-log"
import { observeOperation, OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import {
  LOGIN_APPID,
  LOGIN_DAID,
  LOGIN_PT_3RD_AID,
  UA_DESKTOP,
  WEB_BASE,
} from "./config"
import { createLogger } from "./logger"

const log = createLogger("qr")

const PT_HOST = "https://xui.ptlogin2.qq.com"
const REFERER = `${PT_HOST}/cgi-bin/xlogin?appid=${LOGIN_APPID}&daid=${LOGIN_DAID}&style=33`

const REDIRECT_URI = `${WEB_BASE}/portal/wx_redirect.html?login_type=1&surl=${encodeURIComponent(WEB_BASE + "/")}`

export const POLL_MS = 1200

const QR_TTL_MS = 165_000

export type QrStatus = "waiting" | "scanned" | "confirmed" | "expired" | "refused" | "unknown"

export interface QrSession {

  imageBase64: string

  qrsig: string

  createdAt: number
}

export function ptqrToken(qrsig: string): string {
  let hash = 0
  for (let i = 0; i < qrsig.length; i++) {
    hash += (hash << 5) + qrsig.charCodeAt(i)
    hash = hash & 0x7fffffff
  }
  return String(hash & 0x7fffffff)
}

type FetchResponse = Awaited<ReturnType<typeof fetch>>

function absorbCookies(
  jar: CookieJar,
  response: FetchResponse,
  fallbackDomain: string,
): void {
  const list = response.cookies
  if (!list || !list.length) return
  for (const item of list) {
    if (!item?.name) continue
    jar.set(item.name, item.value, item.domain || fallbackDomain)
  }
}

export const fetchQrCode = observeOperation("qr-login", "fetchQrCode", async function fetchQrCode(diagnostic: OperationLog, jar: CookieJar): Promise<QrSession | null> {
  const url =
    `${PT_HOST}/ssl/ptqrshow?` +
    new URLSearchParams({
      appid: LOGIN_APPID,
      e: "2",
      l: "M",
      s: "3",
      d: "72",
      v: "4",
      t: String(Math.random()),
      daid: LOGIN_DAID,
      pt_3rd_aid: LOGIN_PT_3RD_AID,
    }).toString()

  try {
    const res = await loggedFetch(() => fetch(url, {
      headers: { "User-Agent": UA_DESKTOP, Referer: REFERER },
      timeout: 20,
    }), { traceId: diagnostic.id, endpoint: url })
    if (!res.ok) {
      log.warn(`ptqrshow 状态码 ${res.status}`)
      return null
    }

    absorbCookies(jar, res, ".ptlogin2.qq.com")
    const qrsig = res.cookies?.find(c => c.name === "qrsig")?.value || jar.get("qrsig")
    if (!qrsig) {
      log.warn("ptqrshow 没有下发 qrsig")
      return null
    }

    const data = await res.data()
    const imageBase64 = data.toBase64String()
    if (!imageBase64) {
      log.warn("二维码图片为空")
      return null
    }

    log.event("info", "qr.created", { imageLength: imageBase64.length })
    return { imageBase64, qrsig, createdAt: Date.now() }
  } catch (error) {
    log.warn(`出码失败：${String(error)}`)
    return null
  }
}, { falseIsFailure: true })

export function isQrStale(session: QrSession): boolean {
  return Date.now() - session.createdAt > QR_TTL_MS
}

export interface PollResult {
  status: QrStatus

  redirectUrl: string

  message: string
}

export async function pollQrStatus(jar: CookieJar, qrsig: string): Promise<PollResult> {
  const url =
    `${PT_HOST}/ssl/ptqrlogin?` +
    new URLSearchParams({
      u1: LOGIN_JUMP_URL,
      ptqrtoken: ptqrToken(qrsig),
      ptredirect: "0",
      h: "1",
      t: "1",
      g: "1",
      from_ui: "1",
      ptlang: "2052",
      action: `0-0-${Date.now()}`,
      js_ver: "26100915",
      js_type: "1",
      login_sig: jar.get("pt_login_sig") || "",
      aid: LOGIN_APPID,
      daid: LOGIN_DAID,
      pt_3rd_aid: LOGIN_PT_3RD_AID,
    }).toString()

  try {
    const res = await loggedFetch(() => fetch(url, {
      headers: {
        "User-Agent": UA_DESKTOP,
        Referer: REFERER,
        Cookie: `qrsig=${qrsig}`,
      },
      timeout: 20,
    }), { endpoint: url, quiet: true })
    absorbCookies(jar, res, ".ptlogin2.qq.com")

    const text = await res.text()

    const match = text.match(/ptuiCB\('(\d+)','\d+','([^']*)','\d+','([^']*)'/)
    if (!match) {
      log.event("warn", "qr.invalid_response", { bodyLength: text.length })
      return { status: "unknown", redirectUrl: "", message: "" }
    }

    const code = match[1]
    const redirectUrl = match[2]
    const message = match[3]

    switch (code) {
      case "0":
        return { status: "confirmed", redirectUrl, message }
      case "66":
        return { status: "waiting", redirectUrl: "", message }
      case "67":
        return { status: "scanned", redirectUrl: "", message }
      case "65":
        return { status: "expired", redirectUrl: "", message }
      case "68":
        return { status: "refused", redirectUrl: "", message }
      default:
        log.warn(`未知状态码 ${code}：${message}`)
        return { status: "unknown", redirectUrl: "", message }
    }
  } catch (error) {

    log.warn(`ptqrlogin 请求失败：${String(error)}`)
    return { status: "unknown", redirectUrl: "", message: "" }
  }
}

export const LOGIN_JUMP_URL = "https://graph.qq.com/oauth2.0/login_jump"

export function authorizeEntryUrl(): string {
  return (
    "https://graph.qq.com/oauth2.0/authorize?" +
    [
      "display=pc",
      "response_type=code",
      `client_id=${LOGIN_PT_3RD_AID}`,
      `redirect_uri=${encodeURIComponent(REDIRECT_URI)}`,
      "scope=get_user_info%2Cget_app_friends",
    ].join("&")
  )
}

export const completeSession = observeOperation("qr-login", "completeSession", async function completeSession(
  diagnostic: OperationLog,
  jar: CookieJar,
  redirectUrl: string,
): Promise<{ ok: boolean; code: string | null }> {
  let next = redirectUrl
  let code: string | null = null

  for (let hop = 0; hop < 8 && next; hop++) {
    let res: FetchResponse
    try {
      res = await loggedFetch(() => fetch(next, {
        headers: {
          "User-Agent": UA_DESKTOP,
          Referer: REFERER,
          ...(jar.isEmpty() ? {} : { Cookie: jar.header() }),
        },
        timeout: 20,

        handleRedirect: async () => null,
      }), { traceId: diagnostic.id, endpoint: next })
    } catch (error) {
      log.warn(`跳转第 ${hop} 跳失败：${String(error)}`)
      return { ok: false, code }
    }

    absorbCookies(jar, res, ".qq.com")
    jar.save()

    let location = res.headers.get("Location") ?? ""
    code = pickCode(location) ?? code
    if (code) break

    if (!location && /\/oauth2\.0\/login_jump/.test(next)) {
      code = await postAuthorize(jar)
      break
    }

    if (!location) {

      const body = await res.text().catch(() => "")
      code = pickCode(body) ?? code
      break
    }

    code = pickCode(location) ?? code
    next = location.startsWith("http") ? location : new URL(location, next).toString()

    if (code) break
  }

  const hasSession = Boolean(jar.get("p_skey") || jar.get("skey"))
  log.info(
    `会话建立：p_skey=${jar.get("p_skey") ? "有" : "无"} ` +
      `skey=${jar.get("skey") ? "有" : "无"} code=${code ? "有" : "无"}`,
  )
  return { ok: hasSession, code }
})

async function postAuthorize(jar: CookieJar): Promise<string | null> {
  log.info("POST authorize 换授权码")
  try {
    const res = await loggedFetch(() => fetch(authorizeEntryUrl(), {
      method: "POST",
      headers: {
        "User-Agent": UA_DESKTOP,
        "Content-Type": "application/x-www-form-urlencoded",

        Origin: "https://graph.qq.com",
        Referer: "https://graph.qq.com/oauth2.0/show?which=Login&display=pc",
        Cookie: jar.header(),
      },
      body: authorizeFormBody(jar),
      timeout: 20,
      handleRedirect: async () => null,
    }), { endpoint: authorizeEntryUrl(), method: "POST" })

    absorbCookies(jar, res, ".qq.com")
    jar.save()

    const location = res.headers.get("Location") ?? ""
    const fromLocation = pickCode(location)
    if (fromLocation) {
      log.info("已拿到授权码")
      return fromLocation
    }

    log.warn(
      `POST authorize 无 code：status=${res.status} ` +
        `location=${location ? location : "(无)"} ` +
        `p_skey=${jar.get("p_skey") ? "有" : "无"} ui=${jar.get("ui") ? "有" : "无"} ` +
        `cookieCount=${jar.names().length}`,
    )

    const body = await res.text().catch(() => "")
    const fromBody = pickCode(body)
    if (fromBody) {
      log.info("正文里拿到授权码")
      return fromBody
    }

    return null
  } catch (error) {
    log.warn(`POST authorize 失败：${String(error)}`)
    return null
  }
}

function authorizeFormBody(jar: CookieJar): string {
  const ui = jar.get("ui") || ""
  const pskey = jar.get("p_skey") || ""
  const gtk = pskey ? gtkFromSkey(pskey) : "5381"

  return [
    "response_type=code",
    `client_id=${LOGIN_PT_3RD_AID}`,
    `redirect_uri=${encodeURIComponent(REDIRECT_URI)}`,
    "scope=get_user_info%2Cget_app_friends",
    "state=state",
    "switch=",
    "from_ptlogin=1",
    "src=1",
    "update_auth=1",
    "openapi=1010_1030",
    `g_tk=${gtk}`,
    `auth_time=${Date.now()}`,
    ...(ui ? [`ui=${encodeURIComponent(ui)}`] : []),
  ].join("&")
}

function gtkFromSkey(skey: string): string {
  if (!skey) return "5381"
  let hash = 5381
  for (let i = 0; i < skey.length; i++) {
    hash += (hash << 5) + skey.charCodeAt(i)
    hash = hash & 0x7fffffff
  }
  return String(hash & 0x7fffffff)
}

function pickCode(text: string): string | null {
  const match = text.match(/[?&#]code=([A-Za-z0-9_-]{8,})/)
  return match ? match[1] : null
}
