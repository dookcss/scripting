import { createLogger } from "./logger"

const log = createLogger("nickname-cache")
const keyFor = (uin: string) => `qqmusic.nickname.${uin}`

export function readCachedNickname(uin: string): string {
  if (!uin) return ""
  try {
    const value = Storage.get<string>(keyFor(uin))
    return typeof value === "string" ? value : ""
  } catch (error) {
    log.warn(`昵称缓存读取失败：${String(error).slice(0, 80)}`)
    return ""
  }
}

export function writeCachedNickname(uin: string, nickname: string): void {
  const trimmed = nickname.trim()
  if (!uin || !trimmed) return
  try {
    Storage.set(keyFor(uin), trimmed)
  } catch (error) {
    log.warn(`昵称缓存写入失败：${String(error).slice(0, 80)}`)
  }
}
