import { fileManager } from "../../infrastructure/files/file_manager"
import { database } from "../../infrastructure/persistence/music_database"

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB"
  const units = ["B", "KB", "MB", "GB"]
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = Number((bytes / Math.pow(1024, index)).toFixed(2))
  return `${value} ${units[index]}`
}

export const storageService = {
  getOnlineCacheSize: (): Promise<number> => fileManager.getOnlineCacheSize(),
  getDownloadedSize: (): Promise<number> => fileManager.getStorageSize(),
  clearOnlineCache: (): Promise<number> => fileManager.clearOnlinePlaybackCache(),
  async clearDownloads(): Promise<number> {
    const freed = await fileManager.clearAllDownloads()
    await database.clearAllDownloadFlags()
    return freed
  },
}
