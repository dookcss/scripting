import { md5, generateMid, generateDfid } from "./device"
import { log } from "../../core/logging/logger"

const SALT = "ovEFNp9SKfiU4IhZHPxpro0nnp0jLiUb"
const APPID = "3114"
const CLIENTVER = "12440"

export function buildSignature(
  queryParams: Record<string, string>,
  bodyString = ""
): string {
  const entries: [string, string][] = []
  for (const [k, v] of Object.entries(queryParams)) {
    if (k === "signature") continue
    const unquoted = decodeURIComponent(String(v ?? ""))
    entries.push([k, unquoted])
  }

  entries.sort((a, b) => {
    const ka = a[0]
    const kb = b[0]
    for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
      const ca = i < ka.length ? ka.charCodeAt(i) : -1
      const cb = i < kb.length ? kb.charCodeAt(i) : -1
      if (ca !== cb) return ca - cb
    }
    return ka.length - kb.length
  })
  const paramStr = entries.map(([k, v]) => `${k}=${v}`).join("")
  const rawStr = `${SALT}${paramStr}${bodyString}${SALT}`
  const sig = md5(rawStr)
  log.debug("sign", "签名: rawLen=", rawStr.length, "sig=", sig.slice(0, 16), "…")
  return sig
}

export interface DeviceContext {
  mid: string
  dfid: string
  uuid: string
}

let sharedCtx: DeviceContext | null = null

export function getSharedDeviceContext(): DeviceContext {
  if (!sharedCtx) {
    sharedCtx = createDeviceContext()
    log.info("sign", "创建设备上下文: mid=", sharedCtx.mid.slice(0, 12), "…", "dfid=", sharedCtx.dfid.slice(0, 12), "…")
  }
  return sharedCtx
}

export function createDeviceContext(): DeviceContext {
  const mid = generateMid()
  const dfid = generateDfid()
  return { mid, dfid, uuid: mid }
}

export function baseParams(
  ctx: DeviceContext,
  userid = "0",
  token = ""
): Record<string, string> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  log.debug("sign", "baseParams: userid=", userid, "token=", token ? "***" : "(空)", "clienttime=", clienttime)
  return {
    appid: APPID,
    clientver: CLIENTVER,
    clienttime,
    dfid: ctx.dfid,
    mid: ctx.mid,
    uuid: ctx.uuid,
    userid,
    token,
  }
}

export function buildQueryString(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&")
}

export function buildUrl(
  base: string,
  params: Record<string, string>
): string {
  return `${base}?${buildQueryString(params)}`
}
