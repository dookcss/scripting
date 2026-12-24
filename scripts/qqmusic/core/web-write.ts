import { fetch } from "scripting"
import { loggedFetch } from "./fetch-log"
import { OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import { LIKE_DIR_ID, MUSICS_URL, TIMEOUT_SECONDS, UA_DESKTOP, WEB_BASE } from "./config"
import { gtk, loadSec, peekSandbox } from "./sec"
import { createLogger } from "./logger"
import { readResponseCode } from "./music-rpc"

const log = createLogger("write")

export interface WriteResult {
  ok: boolean
  code: number
  message: string
}

export async function writeFavorite(
  method: "AddSonglist" | "DelSonglist",
  songId: number | null,
  jar: CookieJar,
): Promise<WriteResult> {

  return writeEncrypted(
    "music.musicasset.PlaylistDetailWrite",
    method,

    {
      dirId: LIKE_DIR_ID,
      v_songInfo: songId === null ? [] : [{ songType: 0, songId }],
    },
    jar,
  )
}

export async function writeEncrypted(
  module: string,
  method: string,
  param: Record<string, unknown>,
  jar: CookieJar,
): Promise<WriteResult> {
  const diagnostic = new OperationLog("write", "writeEncrypted", { module, method })
  const finish = (result: WriteResult): WriteResult => {
    diagnostic.event(result.ok ? "info" : "warn", result.ok ? "completed" : "rejected", { ok: result.ok, code: result.code, message: result.message })
    return result
  }
  if (!jar.isCurrentSession()) return finish({ ok: false, code: -2, message: "会话已变化，请重新登录" })
  const keyst = jar.get("qqmusic_key") || jar.get("qm_keyst") || ""
  if (!keyst) return finish({ ok: false, code: -2, message: "需要登录后才能操作" })

  const uin = normalizeUin(jar.uin())
  if (!uin) return finish({ ok: false, code: -2, message: "登录信息不完整，请重新登录" })

  const t = gtk(keyst)

  const payload = JSON.stringify({
    comm: {
      cv: 4747474,
      ct: 24,
      format: "json",
      inCharset: "utf-8",
      outCharset: "utf-8",
      notice: 0,
      platform: "yqq.json",
      needNewCode: 1,
      uin,
      g_tk_new_20200303: t,
      g_tk: t,
    },

    req_1: { module, method, param },
  })

  diagnostic.enter("payload")

  log.debug(`payload ${payload.length}B ${module}/${method}`)

  diagnostic.enter("signer_load")
  const sec = await loadSec()
  if (!sec) return finish({ ok: false, code: -3, message: "签名组件启动失败，请重试" })

  await selfCheckSignature(sec)

  let sign: string
  let encrypted: string
  try {
    diagnostic.enter("sign_encrypt")
    sign = await sec.sign.getSecuritySign(payload)
    encrypted = await sec.seccgi.encrypt(payload)
  } catch (error) {
    diagnostic.event("error", "failed", { error })
    return finish({ ok: false, code: -3, message: "签名失败，请重试" })
  }
  if (!jar.isCurrentSession()) return finish({ ok: false, code: -2, message: "会话已变化，操作已取消" })
  const bodyBytes = toBinaryBytes(encrypted)
  log.event("debug", "write.encrypted", { encryptedLength: encrypted.length, bodyBytes: bodyBytes.length })

  const url = `${MUSICS_URL}?encoding=ag-1&sign=${encodeURIComponent(sign)}`
  const cookieHeader = jar.header()
  log.event("debug", "write.request", { bodyBytes: bodyBytes.length, cookieBytes: cookieHeader.length })

  try {
    diagnostic.enter("request")
    const response = await loggedFetch(() => fetch(url, {
      method: "POST",
      headers: {
        "User-Agent": UA_DESKTOP,
        Referer: `${WEB_BASE}/`,
        "Content-Type": "text/plain",
        Cookie: cookieHeader,
      },

      body: bodyBytes,
      timeout: TIMEOUT_SECONDS,
      handleRedirect: async () => null,
    }), { endpoint: url, method: "POST", traceId: diagnostic.id })

    if (!response.ok) {
      log.warn(`HTTP ${response.status}`)
      return finish({ ok: false, code: response.status, message: `请求失败（HTTP ${response.status}）` })
    }

    diagnostic.enter("decrypt")
    const decrypted = await sec.seccgi.decrypt(await response.bytes())
    const text = typeof decrypted === "string" ? decrypted : new TextDecoder().decode(decrypted)

    diagnostic.enter("parse_response")
    let decoded: unknown
    try { decoded = JSON.parse(text) } catch { throw new Error("写接口响应不是合法 JSON") }
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw new Error("写接口响应格式无效")
    const parsed = decoded as { code?: unknown; req_1?: { code?: unknown; msg?: unknown } }
    const outerCode = readResponseCode(parsed.code) ?? -1
    const block = parsed.req_1
    const innerCode = block && typeof block === "object" && !Array.isArray(block)
      ? readResponseCode(block.code) ?? -1 : -1
    const code = outerCode !== 0 ? outerCode : innerCode
    if (!jar.isCurrentSession()) return finish({ ok: false, code: -2, message: "会话已变化，请刷新状态" })

    if (outerCode === 0 && innerCode === 0) {
      log.info(`${module}/${method} 成功`)
      return finish({ ok: true, code: 0, message: "" })
    }

    diagnostic.event("warn", "server_rejected", { code })
    return finish({ ok: false, code, message: describeCode(code) })
  } catch (error) {
    diagnostic.event("error", "failed", { error })
    return finish({ ok: false, code: -3, message: "网络异常，操作未完成" })
  }
}

function toBinaryBytes(binary: string): Uint8Array {
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index) & 0xff
  }
  return bytes
}

const SELF_CHECK_PAYLOAD =
  '{"comm":{"cv":4747474,"ct":24,"format":"json","inCharset":"utf-8","outCharset":"utf-8",' +
  '"notice":0,"platform":"yqq.json","needNewCode":1,"uin":2906305477,' +
  '"g_tk_new_20200303":539880625,"g_tk":539880625},' +
  '"req_1":{"module":"music.musicasset.PlaylistDetailWrite","method":"DelSonglist",' +
  '"param":{"dirId":201,"v_songInfo":[]}}}'

const SELF_CHECK_EXPECTED = "zzcadef4d0ap8jho9ezd1hsfgwgtcsyom2ryqa42cc5dcb"

function logEnvironment(): void {
  const g = globalThis as any

  const s = peekSandbox() ?? {}

  const desc = (value: unknown): string => {
    if (value === undefined) return "undefined"
    if (value === null) return "null"
    try {
      return typeof value === "object" ? (value.constructor?.name ?? "object") : typeof value
    } catch {
      return "?"
    }
  }

  log.error(
    [
      `sandbox: navigator=${desc(s.navigator)} crypto=${desc(s.crypto)} screen=${desc(s.screen)}`,
      `sandbox: location=${desc(s.location)} document=${desc(s.document)} performance=${desc(s.performance)}`,
      `sandbox: btoa=${desc(s.btoa)} atob=${desc(s.atob)} Data=${desc(s.Data)}`,
      `sandbox: TextEncoder=${desc(s.TextEncoder)} URL=${desc(s.URL)} Blob=${desc(s.Blob)}`,
      `sandbox: UA=${String(s.navigator?.userAgent ?? "(无)").slice(0, 50)}`,
      `app: crypto=${desc(g.crypto)} URL=${desc(g.URL)} Blob=${desc(g.Blob)} structuredClone=${desc(g.structuredClone)}`,
    ].join("\n"),
  )
}

let verifiedSec: unknown = null

async function selfCheckSignature(sec: {
  sign: { getSecuritySign: (payload: string) => Promise<string> }
}): Promise<void> {
  if (verifiedSec === sec) return
  try {
    const actual = await sec.sign.getSecuritySign(SELF_CHECK_PAYLOAD)
    if (actual === SELF_CHECK_EXPECTED) {
      verifiedSec = sec
      log.debug("签名自检通过")
    } else {
      log.error(
        "签名自检失败（本机 VM 环境异常，签名不会被服务端接受）",
      )
      logEnvironment()
    }
  } catch (error) {
    log.error(`签名自检异常：${String(error)}`)
  }
}

function normalizeUin(raw: string): number | string {
  const digits = (raw || "").replace(/^o/, "").replace(/\D/g, "")
  if (!digits) return 0
  return digits.length < 14 ? Number(digits) : digits
}

function describeCode(code: number): string {
  if (code === 1000) return "操作失败：请求被网关拦下，请检查网络"
  if (code === 1101) return "操作失败：账号凭据无效，请重新登录"
  if (code === 2001) return "操作失败：请求签名校验未通过"
  if (code === 40000) return "操作失败：请求参数不正确"
  if (code === 500003) return "操作失败：接口暂不可用"
  return `操作失败（code=${code}）`
}
