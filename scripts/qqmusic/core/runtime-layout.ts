import { INSTANCE_TTL_MS } from "./config"
import { createLogger } from "./logger"
import { ensureDataDirectory, paths } from "./paths"

const log = createLogger("runtime-layout")

function hasLegacyLiveInstances(directory: string): boolean {
  if (!FileManager.existsSync(directory)) return false
  return FileManager.readDirectorySync(directory).some(name => {
    if (!name.startsWith("instance-") || !name.endsWith(".json")) return false
    try {
      const record = JSON.parse(FileManager.readAsStringSync(`${directory}/${name}`)) as { heartbeatAt?: number }
      if (!Number.isSafeInteger(record?.heartbeatAt) || Number(record.heartbeatAt) < 0) return true
      return Date.now() - Number(record.heartbeatAt) <= INSTANCE_TTL_MS
    } catch {
      return true
    }
  })
}

export function migrateRuntimeLayout(): void {
  if (hasLegacyLiveInstances(paths.legacyRuntimeDirectory)) {
    throw new Error("请先关闭所有旧版 QQ音乐实例（含后台播放），再启动新版")
  }
  ensureDataDirectory()
  if (FileManager.existsSync(paths.runtimeMigrationMarker)) return
  if (!FileManager.existsSync(paths.runtimeDirectory)) FileManager.createDirectorySync(paths.runtimeDirectory, true)
  const archive = paths.runtimeArchive
  if (!FileManager.existsSync(archive)) FileManager.createDirectorySync(archive, true)
  if (FileManager.existsSync(paths.legacyRuntimeDirectory)) {
    for (const name of FileManager.readDirectorySync(paths.legacyRuntimeDirectory)) {
      const source = `${paths.legacyRuntimeDirectory}/${name}`
      const target = `${archive}/${name}`
      if (FileManager.existsSync(target)) {
        const size = FileManager.statSync(source).size
        log.warn(`旧运行时文件待处理：${name}（${size}B）`)
        throw new Error(`旧运行时归档冲突：${name}（${size}B），原文件已保留`)
      }
      try { FileManager.renameSync(source, target) } catch (error) {
        if (FileManager.existsSync(source)) throw error
      }
    }
    if (FileManager.readDirectorySync(paths.legacyRuntimeDirectory).length === 0) {
      FileManager.removeSync(paths.legacyRuntimeDirectory)
    }
  }
  FileManager.writeAsStringSync(paths.runtimeMigrationMarker, JSON.stringify({ version: 1, archive: "runtime/legacy" }))
}
