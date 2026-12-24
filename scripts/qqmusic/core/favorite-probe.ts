import { fetch } from "scripting"
import { loggedFetch } from "./fetch-log"
import { observeOperation, OperationLog } from "./operation-log"
import { CookieJar } from "./cookie"
import { LIKE_DIR_ID, MUSICU_SIGN, MUSICU_URL, UA_DESKTOP, WEB_BASE } from "./config"
import { gtk } from "./sec"
import { createLogger } from "./logger"
import { writeFavorite } from "./web-write"

const log = createLogger("probe")

export interface ProbeResult {
  label: string
  code: number | null
  detail: string
}

async function sendPlain(jar: CookieJar): Promise<ProbeResult> {
  const keyst = jar.get("qqmusic_key") || jar.get("qm_keyst") || ""
  const t = gtk(keyst)

  const payload = {
    comm: {
      uin: jar.uin() || "0",
      format: "json",
      ct: 24,
      cv: 4747474,
      platform: "yqq.json",
      needNewCode: 1,
      g_tk_new_20200303: t,
      g_tk: t,
    },
    req_0: {
      module: "music.musicasset.PlaylistDetailWrite",
      method: "DelSonglist",
      param: { dirId: LIKE_DIR_ID, v_songInfo: [] as unknown[] },
    },
  }

  const url = `${MUSICU_URL}?format=json&sign=${MUSICU_SIGN}&data=${encodeURIComponent(
    JSON.stringify(payload),
  )}`

  try {
    const response = await loggedFetch(() => fetch(url, {
      headers: {
        "User-Agent": UA_DESKTOP,
        Referer: `${WEB_BASE}/`,
        Cookie: jar.header(),
      },
      timeout: 20,
      handleRedirect: async () => null,
    }), { endpoint: url })
    if (!response.ok) return { label: "明文通道", code: response.status, detail: `HTTP ${response.status}` }

    const parsed = (await response.json().catch(() => { throw new Error("鉴权响应不是合法 JSON") })) as {
      code?: number
      req_0?: { code?: number; msg?: string }
    }
    const code = Number(parsed.req_0?.code ?? parsed.code ?? -1)
    return { label: "明文通道", code, detail: parsed.req_0?.msg ?? "" }
  } catch (error) {
    return { label: "明文通道", code: null, detail: String(error).slice(0, 60) }
  }
}

async function sendCipher(jar: CookieJar): Promise<ProbeResult> {
  const result = await writeFavorite("DelSonglist", null, jar)
  return {
    label: "密文通道",
    code: result.code,
    detail: result.message || (result.ok ? "鉴权通过" : ""),
  }
}

export const probeFavoriteAuth = observeOperation("favorite-probe", "probeFavoriteAuth", async function probeFavoriteAuth(diagnostic: OperationLog, ): Promise<ProbeResult[]> {
  const jar = CookieJar.load()
  if (!jar.hasLogin()) return []

  const results: ProbeResult[] = []

  const plain = await sendPlain(jar)
  results.push(plain)
  log.info(`${plain.label} → ${plain.code} ${plain.detail}`)

  const cipher = await sendCipher(jar)
  results.push(cipher)
  log.info(`${cipher.label} → ${cipher.code} ${cipher.detail}`)

  return results
})

export function describeProbe(results: ProbeResult[]): string {
  if (results.length === 0) return "未登录，无法探测"

  const lines = results.map(item => `· ${item.label}：${item.code ?? "异常"}`)
  const plain = results.find(item => item.label === "明文通道")
  const cipher = results.find(item => item.label === "密文通道")

  lines.push("")

  const AUTH_ERRORS = [1101, 2001, 1000, 10006]

  if (cipher?.code === 0) {
    lines.push("密文通道通过：鉴权正常，收藏写入可用。")
  } else if (plain && cipher && plain.code === cipher.code) {

    lines.push(`两条通道返回一致（${plain.code}）：问题不在通道，检查登录态。`)
  } else if (cipher && cipher.code !== null && cipher.code > 0 && !AUTH_ERRORS.includes(cipher.code)) {

    lines.push(`密文通道返回 ${cipher.code}：鉴权已通过，仅参数被拒（探测用空数组）。`)
  } else if (cipher) {
    lines.push(`密文通道返回 ${cipher.code ?? "异常"}，详见上方日志。`)
  }

  if (plain?.code === 1101) {
    lines.push("（明文通道返回 1101 属预期 —— 该通道不收写操作。）")
  }

  return lines.join("\n")
}
