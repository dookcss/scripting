import { Path } from "scripting"
import { settings } from "../core/config/settings"
import { log, setDebugLogEnabled } from "../core/logging/logger"
import { player } from "../features/player/player"
import { fileManager } from "../infrastructure/files/file_manager"
import { database } from "../infrastructure/persistence/music_database"

export type BootstrapOptions = Record<string, never>

async function ensureSessionBusDir(): Promise<void> {
  try {
    const dir = Path.join(
      FileManager.appGroupDocumentsDirectory,
      "Scripting KUW",
      "session-bus",
    )
    await FileManager.createDirectory(dir, true)
  } catch (e) {
    log.warn("app", "session-bus 目录创建失败:", e)
  }
}

export async function bootstrapKuw(_options: BootstrapOptions = {}): Promise<void> {
  log.info("app", "bootstrap 开始")
  setDebugLogEnabled(settings.getDebugLog())
  await fileManager.init()
  await ensureSessionBusDir()
  await database.init()
  await player.init()
  log.info("app", "bootstrap 完成")
}