import { fetch } from "scripting"
import { MUSICU_URL } from "./config"
import { CookieJar } from "./cookie"
import { getDeviceId, getQimei36 } from "./device-id"
import { loggedFetch } from "./fetch-log"
import { createLogger } from "./logger"
import {
  buildConnectPacket,
  buildDisconnectPacket,
  buildPingReqPacket,
  buildSubscribePacket,
  concatBytes,
  parseMqttPackets,
  type MqttPacket,
} from "./mqtt5"
import { ApiError, readMusicuBlock, readResponseCode, requireRecord } from "./music-rpc"
import { writeCachedNickname } from "./nickname-cache"
import { observeOperation, OperationLog } from "./operation-log"
import { openBinaryWebSocket, type BinaryWebSocket, type WsTransportKind } from "./ws-transport"

const log = createLogger("app-qr")

const MQTT_WS_URL = "wss://mu.y.qq.com/ws/handshake"
const APP_UA = "QQMusic/14090008 (com.tencent.qqmusic; build:14090008; iOS 17.4.0) Alamofire/5.6.4"
const DEFAULT_KEEP_ALIVE = 45
const DEVICE_LIMIT_ERROR_CODE = 20279
const MAX_REDIRECTS = 3

export const DEVICE_LIMIT_MESSAGE =
  "登录设备数已达上限（20279），请在 QQ 音乐 App「设置 → 账号与安全 → 登录设备管理」移除旧设备后重试。"

export interface AppQrSession {
  qrcodeID: string
  imageBase64: string
  uid: string
  sid: string
  transport: WsTransportKind
  close: () => void
}

export type AppQrEvent =
  | { type: "scanned" }
  | { type: "canceled" }
  | { type: "timeout" }
  | { type: "failed"; reason: string }
  | { type: "cookies"; tempUin: string; tempKey: string }
  | { type: "closed"; reason: string }

interface AndroidCommOptions {
  uid?: string
  sid?: string
  ct?: number
  cv?: number
  tmeLoginType?: number
}

function buildAndroidComm(opts: AndroidCommOptions = {}): Record<string, unknown> {
  const deviceId = getDeviceId()
  const qimei36 = getQimei36()
  return {
    ct: opts.ct ?? 11,
    cv: opts.cv ?? 14090008,
    v: 14090008,
    chid: "10003505",
    tmeAppID: "qqmusic",
    tmeLoginType: opts.tmeLoginType ?? 2,
    qq: "0",
    authst: "",
    OpenUDID: deviceId,
    OpenUDID2: deviceId,
    udid: deviceId,
    QIMEI36: qimei36,
    uid: opts.uid ?? "",
    sid: opts.sid ?? "",
  }
}

async function postAndroidMusicu(
  traceId: string,
  comm: Record<string, unknown>,
  module: string,
  method: string,
  param: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await loggedFetch(() => fetch(MUSICU_URL, {
    method: "POST",
    headers: {
      Accept: "application/json,text/plain,*/*",
      "Content-Type": "application/json; charset=UTF-8",
      Origin: "https://y.qq.com",
      Referer: "https://y.qq.com/",
      "User-Agent": APP_UA,
    },
    body: JSON.stringify({
      comm,
      req: { module, method, param },
    }),
    timeout: 20,
  }), { traceId, endpoint: MUSICU_URL, method: "POST" })

  if (!res.ok) {
    throw new ApiError(`请求 ${method} 失败（HTTP ${res.status}）`, res.status)
  }

  const text = await res.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new ApiError(`${method} 响应非 JSON`, -1)
  }
  const root = requireRecord(parsed, `${method} 响应`)
  const block = root.req ?? root.req_0 ?? root.request
  if (block && typeof block === "object" && !Array.isArray(block)) {
    const code = readResponseCode((block as Record<string, unknown>).code)
    if (code !== null && code !== 0) {
      throw new ApiError(`${method} 返回 code=${code}`, code)
    }
  }
  const key = root.req !== undefined ? "req" : root.req_0 !== undefined ? "req_0" : "request"
  return readMusicuBlock(root, key)
}

function stripDataUriPrefix(raw: string): string {
  const idx = raw.indexOf("base64,")
  return idx >= 0 ? raw.slice(idx + 7).trim() : raw.trim()
}

function extractCookieVal(entry: unknown): string {
  if (typeof entry === "string") return entry.trim()
  if (entry && typeof entry === "object" && typeof (entry as any).value === "string") {
    return (entry as any).value.trim()
  }
  return ""
}

function resolveRedirectWsUrl(serverReference: string): string {
  const ref = serverReference.trim()
  if (!ref) return MQTT_WS_URL
  if (ref.startsWith("wss://") || ref.startsWith("ws://")) {
    return ref.includes("/ws/") ? ref : `${ref.replace(/\/+$/, "")}/ws/handshake`
  }
  const host = ref.replace(/^https?:\/\//, "").replace(/\/+$/, "")
  return host.includes("/") ? `wss://${host}` : `wss://${host}/ws/handshake`
}

class MqttRedirectError extends Error {
  constructor(readonly targetUrl: string) {
    super(`MQTT redirect to ${targetUrl}`)
  }
}

async function connectMqttOnTransport(
  transport: WsTransportKind,
  qrcodeID: string,
  onEvent: (event: AppQrEvent) => void,
): Promise<{ close: () => void; transport: WsTransportKind }> {
  let currentUrl = MQTT_WS_URL

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const ws: BinaryWebSocket = await openBinaryWebSocket(currentUrl, ["mqtt"], 10_000, transport)

    let closed = false
    let buffer: Uint8Array = new Uint8Array(0)
    let pingTimer: ReturnType<typeof setInterval> | null = null

    const closeAll = () => {
      if (closed) return
      closed = true
      if (pingTimer !== null) {
        clearInterval(pingTimer)
        pingTimer = null
      }
      try { ws.send(buildDisconnectPacket()) } catch (_) {}
      ws.close()
    }

    try {
      await new Promise<void>((resolve, reject) => {
        let subacked = false
        let settled = false
        const handshakeTimer = setTimeout(() => {
          if (!settled) {
            settled = true
            closeAll()
            reject(new Error(`MQTT 握手超时（transport=${transport}）`))
          }
        }, 8_000)

        const finishHandshake = (err?: Error) => {
          if (settled) return
          settled = true
          clearTimeout(handshakeTimer)
          if (err) {
            closeAll()
            reject(err)
          } else {
            resolve()
          }
        }

        const handlePacket = (packet: MqttPacket) => {
          if (closed) return
          if (packet.type === "connack") {
            if ((packet.reasonCode === 0x9c || packet.reasonCode === 0x9d) && packet.serverReference) {
              const nextUrl = resolveRedirectWsUrl(packet.serverReference)
              log.info(`收到 MQTT 服务器重定向（code=${packet.reasonCode}）→ ${nextUrl}`)
              finishHandshake(new MqttRedirectError(nextUrl))
              return
            }
            if (packet.reasonCode !== 0) {
              finishHandshake(new Error(`MQTT CONNACK 被拒（code=${packet.reasonCode}）`))
              return
            }
            log.info(`MQTT CONNACK 成功（keepAlive=${packet.serverKeepAlive ?? DEFAULT_KEEP_ALIVE}）`)
            const effectiveKeepAlive =
              packet.serverKeepAlive && packet.serverKeepAlive > 0
                ? packet.serverKeepAlive
                : DEFAULT_KEEP_ALIVE
            const pingIntervalMs = Math.max(10, Math.floor(effectiveKeepAlive / 2)) * 1000
            pingTimer = setInterval(() => {
              if (!closed) {
                try { ws.send(buildPingReqPacket()) } catch (_) {}
              }
            }, pingIntervalMs)

            const subscribeTopic = `management.qrcode_login/${qrcodeID}`
            ws.send(buildSubscribePacket(1, subscribeTopic, [
              { key: "authorization", value: "tmelogin" },
              { key: "pubsub", value: "unicast" },
            ]))
            return
          }

          if (packet.type === "suback") {
            const ok = packet.reasonCodes.length > 0 && packet.reasonCodes.every(code => code < 0x80)
            if (!ok) {
              finishHandshake(new Error(`MQTT 订阅被拒（codes=${packet.reasonCodes.join(",")}）`))
              return
            }
            subacked = true
            log.info("MQTT SUBACK 成功")
            finishHandshake()
            return
          }

          if (packet.type === "publish") {
            let payload: Record<string, unknown> = {}
            if (packet.payloadText.trim()) {
              try {
                const parsed = JSON.parse(packet.payloadText)
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                  payload = parsed as Record<string, unknown>
                }
              } catch {
                log.warn("收到非 JSON 的 MQTT PUBLISH 负载")
              }
            }

            const msgType = String(packet.userProperties.type ?? payload.type ?? "")
            log.event("info", "app_qr.mqtt_event", { type: msgType })
            if (msgType === "scanned") {
              onEvent({ type: "scanned" })
            } else if (msgType === "canceled") {
              onEvent({ type: "canceled" })
            } else if (msgType === "timeout") {
              onEvent({ type: "timeout" })
            } else if (msgType === "loginFailed") {
              const msg = String(payload.msg ?? payload.message ?? "扫码登录失败")
              onEvent({ type: "failed", reason: msg })
            } else if (msgType === "cookies") {
              const cookies = (payload.cookies && typeof payload.cookies === "object")
                ? (payload.cookies as Record<string, unknown>)
                : payload
              const tempUin = extractCookieVal(cookies.qqmusic_uin ?? cookies.uin ?? cookies.musicid)
              const tempKey = extractCookieVal(cookies.qqmusic_key ?? cookies.qm_keyst ?? cookies.musickey)
              if (!tempUin || !tempKey) {
                onEvent({ type: "failed", reason: "扫码回调缺少临时凭据" })
                return
              }
              onEvent({ type: "cookies", tempUin, tempKey })
            }
            return
          }

          if (packet.type === "disconnect") {
            if (!subacked) {
              finishHandshake(new Error(`MQTT 服务端主动断开（code=${packet.reasonCode}）`))
            } else {
              onEvent({ type: "closed", reason: `disconnect:${packet.reasonCode}` })
            }
          }
        }

        ws.onMessage(chunk => {
          if (closed) return
          buffer = concatBytes(buffer, chunk)
          try {
            const { packets, remaining } = parseMqttPackets(buffer)
            buffer = remaining
            for (const pkt of packets) handlePacket(pkt)
          } catch (error) {
            log.warn(`MQTT 报文解析失败：${String(error)}`)
            if (!subacked) finishHandshake(new Error("MQTT 报文解析异常"))
          }
        })

        ws.onError(reason => {
          if (!subacked) finishHandshake(new Error(reason))
          else onEvent({ type: "failed", reason })
        })

        ws.onClose(reason => {
          if (!subacked) {
            finishHandshake(new Error(`MQTT 连接关闭（${reason}）`))
          } else if (!closed) {
            onEvent({ type: "closed", reason })
          }
        })

        ws.send(buildConnectPacket({
          keepAlive: DEFAULT_KEEP_ALIVE,
          authMethod: "pass",
          userProperties: [
            { key: "tmeAppID", value: "qqmusic" },
            { key: "business", value: "management" },
            { key: "hashTag", value: qrcodeID },
            { key: "clientTag", value: "management.user" },
            { key: "userID", value: qrcodeID },
          ],
        }))
      })

      return { close: closeAll, transport }
    } catch (error) {
      closeAll()
      if (error instanceof MqttRedirectError && redirectCount < MAX_REDIRECTS) {
        currentUrl = error.targetUrl
        continue
      }
      throw error
    }
  }

  throw new Error("MQTT 服务器重定向次数超限")
}

export const startAppQrSession = observeOperation(
  "app-qr",
  "startAppQrSession",
  async function startAppQrSession(
    diagnostic: OperationLog,
    onEvent: (event: AppQrEvent) => void,
  ): Promise<AppQrSession> {

    const sessionData = await postAndroidMusicu(
      diagnostic.id,
      buildAndroidComm(),
      "music.getSession.session",
      "GetSession",
      { uid: "", vkey: 0, caller: 0 },
    )
    const nested = (sessionData.session && typeof sessionData.session === "object")
      ? (sessionData.session as Record<string, unknown>)
      : sessionData
    const uid = String(nested.uid ?? sessionData.uid ?? "")
    const sid = String(nested.sid ?? sessionData.sid ?? "")
    if (!uid || !sid) {
      throw new Error("GetSession 未返回有效 uid/sid")
    }
    log.info("已获取移动端登录会话")

    const qrData = await postAndroidMusicu(
      diagnostic.id,
      buildAndroidComm({ uid, sid, ct: 23, cv: 0 }),
      "music.login.LoginServer",
      "CreateQRCode",
      { tmeAppID: "qqmusic", ct: 11, cv: 14090008 },
    )
    const qrcodeID = String(qrData.qrcodeID ?? qrData.qrCodeID ?? "")
    const rawQr = String(qrData.qrcode ?? qrData.qrCode ?? "")
    const imageBase64 = stripDataUriPrefix(rawQr)
    if (!qrcodeID || !imageBase64) {
      throw new Error("CreateQRCode 未返回二维码数据")
    }
    log.event("info", "app_qr.created", { imageLength: imageBase64.length })

    let conn: { close: () => void; transport: WsTransportKind } | null = null
    let lastError: unknown = null
    for (const kind of ["webview", "native"] as const) {
      try {
        conn = await connectMqttOnTransport(kind, qrcodeID, onEvent)
        break
      } catch (error) {
        lastError = error
        log.warn(`MQTT 通道 ${kind} 握手失败：${String(error)}`)
      }
    }
    if (!conn) {
      throw lastError instanceof Error ? lastError : new Error(String(lastError || "MQTT 通道不可用"))
    }

    log.info(`MQTT 通用扫码通道已就绪（transport=${conn.transport}）`)
    return {
      qrcodeID,
      imageBase64,
      uid,
      sid,
      transport: conn.transport,
      close: conn.close,
    }
  },
)

export interface AppQrExchangeResult {
  ok: boolean
  code: number
  reason: string
  hasRefreshKey: boolean
}

export const completeAppQrLogin = observeOperation(
  "app-qr",
  "completeAppQrLogin",
  async function completeAppQrLogin(
    diagnostic: OperationLog,
    session: Pick<AppQrSession, "qrcodeID" | "uid" | "sid">,
    tempUin: string,
    tempKey: string,
    jar: CookieJar,
  ): Promise<AppQrExchangeResult> {
    if (!jar.isCurrentSession()) {
      return { ok: false, code: -2, reason: "会话已变化，请重新登录", hasRefreshKey: false }
    }

    const numericUin = Number(tempUin.replace(/\D/g, ""))
    try {
      const data = await postAndroidMusicu(
        diagnostic.id,
        buildAndroidComm({ uid: session.uid, sid: session.sid, tmeLoginType: 6 }),
        "music.login.LoginServer",
        "Login",
        {
          musicid: Number.isFinite(numericUin) && numericUin > 0 ? numericUin : tempUin,
          qrCodeID: session.qrcodeID,
          token: tempKey,
        },
      )

      if (!jar.isCurrentSession()) {
        return { ok: false, code: -2, reason: "会话已变化，请重新登录", hasRefreshKey: false }
      }

      const musickey = String(data.musickey ?? "")
      if (!musickey) {
        return { ok: false, code: -1, reason: "服务端未返回音乐密钥", hasRefreshKey: false }
      }

      const finalUin = String(data.str_musicid ?? data.musicid ?? tempUin).replace(/\D/g, "") || tempUin
      const rawWxUin = String(data.wxuin ?? "").trim()
      const hasValidWxUin = rawWxUin !== "" && rawWxUin !== "0"
      const isWechatKey = musickey.startsWith("W_X") || hasValidWxUin
      const tmeLoginType = isWechatKey ? "1" : "2"

      jar.set("uin", finalUin, ".qq.com")
      jar.set("qqmusic_uin", finalUin, ".qq.com")
      if (isWechatKey) {
        jar.set("wxuin", hasValidWxUin ? rawWxUin : finalUin, ".qq.com")
      }
      jar.set("qm_keyst", musickey, ".qq.com")
      jar.set("qqmusic_key", musickey, ".qq.com")
      jar.set("tmeLoginType", tmeLoginType, ".qq.com")
      jar.set("login_type", tmeLoginType, ".qq.com")
      jar.set("qm_login_channel", "app_qr", ".qq.com")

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
      if (nick) writeCachedNickname(finalUin, nick)

      log.event("info", "app_qr.login_succeeded", {
        tmeLoginType,
        hasRefreshKey: Boolean(refreshKey),
        hasRefreshToken: Boolean(refreshToken),
      })
      return { ok: true, code: 0, reason: "登录成功", hasRefreshKey: Boolean(refreshKey) }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === DEVICE_LIMIT_ERROR_CODE) {
          log.warn("触发设备数超限 20279")
          return { ok: false, code: error.code, reason: DEVICE_LIMIT_MESSAGE, hasRefreshKey: false }
        }
        return { ok: false, code: error.code, reason: `换取正式凭据失败（code=${error.code}）`, hasRefreshKey: false }
      }
      log.warn(`换取正式凭据异常：${String(error)}`)
      return { ok: false, code: -1, reason: "换取正式凭据时网络异常，请重试", hasRefreshKey: false }
    }
  },
)
