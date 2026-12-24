import { Script } from "scripting"
import { ensureDislikeLoaded } from "./dislike"
import { createLogger, recordAppStart } from "./logger"
import { musicPlayer } from "./player-manager"
import { Runtime } from "./runtime"

const log = createLogger("app")
let started = false

export function startAppInstance(): void {
  if (started) return
  recordAppStart(Script.metadata.version)
  try {
    Runtime.start()
    musicPlayer.restoreLastSong()
    void ensureDislikeLoaded().catch(error => log.warn(`预热不喜欢列表失败：${String(error)}`))
    started = true
  } catch (error) {
    try { musicPlayer.dispose() } finally { Runtime.stop() }
    throw error
  }
}

export function stopAppInstance(): void {
  if (!started) return
  started = false
  try {
    musicPlayer.dispose()
  } catch (error) {
    log.event("warn", "app.cleanup_failed", { error })
  } finally {
    Runtime.stop()
  }
}
