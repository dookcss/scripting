import { loggedFetch } from "./fetch-log"
import { observeOperation, OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import { LOGIN_PT_3RD_AID, MUSICU_URL, UA_DESKTOP, WEB_BASE } from "./config"
import { createLogger } from "./logger"
import { fetch } from "scripting"
import { readMusicuBlock } from "./music-rpc"

const log = createLogger("auth")

export const captureClientIds = observeOperation("web-login", "captureClientIds", async function captureClientIds(diagnostic: OperationLog, jar: CookieJar, persist = true): Promise<boolean> {
  let controller: WebViewController | null = null
  try {
    controller = new WebViewController({ ephemeral: false })
    await controller.loadURL(`${WEB_BASE}/`)
    const all = await controller.getAllCookies()

    let changed = false
    for (const name of ["_tme_did", "_tme_cid"]) {
      const item = all.find(cookie => cookie.name === name)
      if (item?.value && jar.get(name) !== item.value) {
        jar.set(name, item.value, ".qq.com")
        changed = true
      }
    }
    if (changed && persist && !jar.save()) return false
    return jar.has("_tme_did") && jar.has("_tme_cid")
  } catch (error) {
    log.warn(`获取客户端标识失败：${String(error)}`)
    return false
  } finally {
    controller?.dispose()
  }
})

const STORAGE_KEY_LOGIN_FIELDS = "qqmusic.loginFields"

function recordLoginResponse(data: Record<string, unknown>): void {
  try {
    const summary: Record<string, boolean> = {}
    for (const key of Object.keys(data)) {
      const value = data[key]
      summary[key] = value !== undefined && value !== null && String(value) !== ""
    }
    Storage.set(STORAGE_KEY_LOGIN_FIELDS, JSON.stringify(summary))
  } catch (error) {
    log.warn(`记录登录字段失败：${String(error)}`)
  }
}

export function readLoginFields(): Record<string, boolean> | null {
  const raw = Storage.get<string>(STORAGE_KEY_LOGIN_FIELDS)
  if (!raw) return null
  try {
    return JSON.parse(raw) as Record<string, boolean>
  } catch (_) {
    return null
  }
}

export function authorizeUrl(): string {
  const redirect = `${WEB_BASE}/portal/wx_redirect.html?login_type=1&target_url=${WEB_BASE}/`
  return (
    "https://graph.qq.com/oauth2.0/authorize?" +
    [
      "which=Login",
      "display=pc",
      "response_type=code",
      `client_id=${LOGIN_PT_3RD_AID}`,
      `redirect_uri=${encodeURIComponent(redirect)}`,
      "state=state",
      "scope=get_user_info%2Cget_app_friends",
    ].join("&")
  )
}

export const exchangeMusicKey = observeOperation("web-login", "exchangeMusicKey", async function exchangeMusicKey(
  diagnostic: OperationLog,
  code: string,
  jar: CookieJar,
  controller?: WebViewController,
): Promise<boolean> {
  if (!jar.isCurrentSession()) return false
  const payload = {
    comm: { g_tk: 5381, platform: "yqq", ct: 24, cv: 0 },
    req: {
      module: "QQConnectLogin.LoginServer",
      method: "QQLogin",
      param: { code },
    },
  }

  let text = controller ? await requestInPage(controller, payload) : ""
  if (!text) {
    text = await requestDirect(payload, jar)
  }
  if (!text) return false

  try {

    let decoded: unknown
    try { decoded = JSON.parse(text) } catch {
      diagnostic.event("warn", "invalid_json", { bodyLength: text.length })
      return false
    }
    const data = readMusicuBlock(decoded, "req")
    if (!jar.isCurrentSession()) return false
    const musickey = typeof data.musickey === "string" ? data.musickey : ""
    if (!musickey) {

      log.event("warn", "login.missing_credential", { fields: Object.keys(data) })
      return false
    }

    recordLoginResponse(data)

    const musicid = String(data.str_musicid ?? data.musicid ?? "")
    jar.set("qqmusic_key", musickey, ".qq.com")
    jar.set("qm_keyst", musickey, ".qq.com")

    if (musicid) {
      jar.setIfAbsent("uin", musicid, ".qq.com")
      jar.setIfAbsent("p_uin", `o0${musicid}`, ".qq.com")
      jar.setIfAbsent("ptui_loginuin", musicid, ".qq.com")
    }

    const encryptUin = String(data.encryptUin ?? "")
    if (encryptUin) jar.set("euin", encryptUin, ".qq.com")

    const keyCreateTime = String(data.musickeyCreateTime ?? "")
    if (keyCreateTime) jar.set("psrf_musickey_createtime", keyCreateTime, ".qq.com")

    jar.set("login_type", "1", ".qq.com")

    const accessToken = String(data.access_token ?? "")
    if (accessToken) jar.set("psrf_qqaccess_token", accessToken, ".qq.com")

    const refreshToken = String(data.refresh_token ?? "")
    if (refreshToken) jar.set("psrf_qqrefresh_token", refreshToken, ".qq.com")

    const openid = String(data.openid ?? "")
    if (openid) jar.set("psrf_qqopenid", openid, ".qq.com")

    const unionid = String(data.unionid ?? "")
    if (unionid) jar.set("psrf_qqunionid", unionid, ".qq.com")

    const refreshKey = String(data.refresh_key ?? "")
    if (refreshKey) jar.set("refresh_key", refreshKey, ".qq.com")

    const keyExpiresIn = Number(data.keyExpiresIn ?? 0)
    const expiredAt = Number(data.expired_at ?? 0)
    const accessExpiresAt = expiredAt || (keyExpiresIn ? Math.floor(Date.now() / 1000) + keyExpiresIn : 0)
    if (accessExpiresAt) {
      jar.set("psrf_access_token_expiresAt", String(accessExpiresAt), ".qq.com")
    }

    await captureClientIds(jar, false)
    if (!jar.isCurrentSession() || !jar.save()) return false

    log.event("info", "login.completed", { authenticated: jar.hasLogin() })
    return jar.hasLogin()
  } catch (error) {
    log.warn(`QQLogin 响应解析失败：${String(error)}`)
    return false
  }
}, { falseIsFailure: true })

async function requestInPage(
  controller: WebViewController,
  payload: Record<string, unknown>,
): Promise<string> {
  const url = MUSICU_URL
  const body = JSON.stringify(payload)
  const script = `
    var done = false, result = ""
    try {
      var xhr = new XMLHttpRequest()
      xhr.open("POST", ${JSON.stringify(url)}, false)
      xhr.withCredentials = true
      xhr.setRequestHeader("Content-Type", "application/x-www-form-urlencoded")
      xhr.send(${JSON.stringify(body)})
      result = xhr.status >= 200 && xhr.status < 300
        ? (xhr.responseText || "") : "__ERR__:HTTP " + xhr.status
      done = true
    } catch (error) {
      result = "__ERR__:" + (error && error.message ? error.message : String(error))
    }
    return result
  `

  const text = await controller.evaluateJavaScript<string>(script).catch(error => {
    log.warn(`页面内换票失败：${String(error)}`)
    return ""
  })

  if (!text) return ""

  if (text.startsWith("__ERR__:")) {
    log.warn("页面内换票异常（已省略页面返回文本）")
    return ""
  }
  log.debug(`页面内换票返回 ${text.length} 字符`)
  return text
}

async function requestDirect(
  payload: Record<string, unknown>,
  jar?: CookieJar,
): Promise<string> {
  try {

    const cookie =
      jar && !jar.isEmpty()
        ? jar.headerWhere(entry => {
            const d = (entry.domain || "").replace(/^\./, "").toLowerCase()
            return !d || d === "qq.com" || d.endsWith(".qq.com")
          })
        : ""
    const res = await loggedFetch(() => fetch(MUSICU_URL, {
      method: "POST",
      headers: {
        "User-Agent": UA_DESKTOP,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "*/*",
        Referer: `${WEB_BASE}/`,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(payload),
      timeout: 20,
      handleRedirect: async () => null,
    }), { endpoint: MUSICU_URL, method: "POST" })
    if (!res.ok) { log.warn(`QQLogin HTTP ${res.status}`); return "" }
    return await res.text()
  } catch (error) {
    log.warn(`QQLogin 请求失败：${String(error)}`)
    return ""
  }
}
