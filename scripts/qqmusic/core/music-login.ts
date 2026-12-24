import { observeOperation, OperationLog } from "./operation-log"
import { musicu } from "./api"
import { CookieJar } from "./cookie"
import { LOGIN_APPID } from "./config"
import { createLogger } from "./logger"

const log = createLogger("login")

export interface MusicLoginResult {

  code: number

  fields: string[]

  ok: boolean
}

export const refreshMusicKey = observeOperation("music-login", "refreshMusicKey", async function refreshMusicKey(diagnostic: OperationLog, jar: CookieJar): Promise<MusicLoginResult> {
  const uin = jar.uin()
  if (!uin) return { code: -1, fields: [], ok: false }

  try {
    const data = await musicu<Record<string, unknown>>(
      "music.login.LoginServer",
      "Login",
      { uin, appid: LOGIN_APPID },
      jar,
      diagnostic.id,
    )

    const fields = Object.keys(data ?? {})
    const musickey = String((data as any)?.musickey ?? "")
    if (!musickey) {
      log.info(`登录模块未返回 musickey，字段=${fields.join(",")}`)
      return { code: 0, fields, ok: false }
    }

    jar.set("qm_keyst", musickey, ".qq.com")
    jar.set("qqmusic_key", musickey, ".qq.com")

    const createTime = String((data as any)?.musickeyCreateTime ?? "")
    if (createTime) jar.set("psrf_musickey_createtime", createTime, ".qq.com")

    const encryptUin = String((data as any)?.encryptUin ?? "")
    if (encryptUin) jar.set("euin", encryptUin, ".qq.com")

    if (!jar.isCurrentSession() || !jar.save()) return { code: -2, fields, ok: false }
    log.info(`音乐站换票成功，字段=${fields.join(",")}`)
    return { code: 0, fields, ok: true }
  } catch (error) {
    const code = Number((error as any)?.code ?? -1)
    log.info(`音乐站换票失败：code=${code} ${String(error).slice(0, 60)}`)
    return { code, fields: [], ok: false }
  }
})

export function describeMusicLogin(result: MusicLoginResult): string {
  if (result.ok) return "音乐站换票成功"
  if (result.code === 10006) return "音乐站换票被拒（10006）：缺少 QQ 侧登录 cookie"
  if (result.code === 104400) return "音乐站换票被拒（104400）：参数不完整"
  if (result.fields.length > 0) return `换票返回了字段但无 musickey：${result.fields.join("、")}`
  return `音乐站换票失败（code=${result.code}）`
}
