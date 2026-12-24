import { Path } from "scripting"
import { settings } from "../../core/config/settings"
import { log } from "../../core/logging/logger"
import { request } from "../network/request"

const TAG = "file"

class KUWFileManager {
  private readyPath: string | null = null
  private initPromise: Promise<void> | null = null
  private initPromisePath: string | null = null

  private get rootPath(): string {
    return settings.getBasePath()
  }

  private get audioDir(): string {
    return Path.join(this.rootPath, "audio")
  }

  private get coverDir(): string {
    return Path.join(this.rootPath, "cover")
  }

  private get widgetCoverDir(): string {
    return Path.join(FileManager.appGroupDocumentsDirectory, "Scripting KUW", "widget-cover")
  }

  private get cacheDir(): string {
    return Path.join(this.rootPath, "cache")
  }

  private get streamCacheDir(): string {
    return Path.join(FileManager.temporaryDirectory, "kuw-stream")
  }

  private get prewarmDir(): string {
    return Path.join(FileManager.temporaryDirectory, "kuw-prewarm")
  }

  static readonly MAX_CACHE_BYTES = 5 * 1024 * 1024 * 1024

  async init(): Promise<void> {
    const rootPath = this.rootPath
    log.info(TAG, "init: basePath=", rootPath)
    if (this.readyPath === rootPath) {
      log.info(TAG, "init: 已初始化过，跳过")
      return
    }
    if (this.initPromise) {
      if (this.initPromisePath === rootPath) return this.initPromise
      await this.initPromise
      return this.init()
    }

    this.initPromisePath = rootPath
    this.initPromise = (async () => {
      await FileManager.createDirectory(rootPath, true)
      await FileManager.createDirectory(Path.join(rootPath, "audio"), true)
      await FileManager.createDirectory(Path.join(rootPath, "cover"), true)
      await FileManager.createDirectory(this.cacheDir, true)
      await FileManager.createDirectory(this.widgetCoverDir, true)
      await FileManager.createDirectory(this.streamCacheDir, true)
      this.readyPath = rootPath
      log.info(TAG, "init 完成")
    })()

    try {
      await this.initPromise
    } catch (e) {
      log.error(TAG, "init 失败:", e)
      throw e
    } finally {
      this.initPromise = null
      this.initPromisePath = null
    }
  }

  getAudioPath(id: string, ext = "mp3"): string {
    const safe = id.replace(/[^a-zA-Z0-9._-]/g, "_")
    return Path.join(this.audioDir, `${safe}.${ext}`)
  }

  getCoverPath(id: string): string {
    const safe = id.replace(/[^a-zA-Z0-9._-]/g, "_")
    return Path.join(this.coverDir, `${safe}.jpg`)
  }

  getWidgetCoverPath(id: string): string {
    const safe = id.replace(/[^a-zA-Z0-9._-]/g, "_")
    return Path.join(this.widgetCoverDir, `${safe}.jpg`)
  }

  async findLocalWidgetCover(id: string): Promise<string> {
    if (!id) return ""
    try {
      await FileManager.createDirectory(this.widgetCoverDir, true)
    } catch {

    }

    const widgetPath = this.getWidgetCoverPath(id)
    if (await FileManager.exists(widgetPath)) return widgetPath

    const libraryPath = this.getCoverPath(id)
    if (!(await FileManager.exists(libraryPath))) return ""

    try {
      try {
        await FileManager.copyFile(libraryPath, widgetPath)
      } catch {
        const bytes = await FileManager.readAsBytes(libraryPath)
        await FileManager.writeAsBytes(widgetPath, bytes)
      }
      if (await FileManager.exists(widgetPath)) return widgetPath
    } catch {

    }
    return ""
  }

  async findAudioPath(id: string): Promise<string | null> {
    for (const ext of ["mp3", "flac", "m4a", "aac", "wav", "ogg"]) {
      const path = this.getAudioPath(id, ext)
      if (await FileManager.exists(path)) return path
    }
    return null
  }

  getCachePath(id: string, ext = "mp3"): string {
    const safe = id.replace(/[^a-zA-Z0-9._-]/g, "_")
    return Path.join(this.cacheDir, `${safe}.${ext}`)
  }

  async findCacheAudio(id: string): Promise<string | null> {
    for (const ext of ["mp3", "flac", "m4a", "aac", "wav", "ogg"]) {
      const path = this.getCachePath(id, ext)
      if (await FileManager.exists(path)) return path
    }
    return null
  }

  async listCacheEntries(): Promise<{ id: string; hash: string; path: string; size: number; mtime: number }[]> {
    if (!(await FileManager.exists(this.cacheDir))) return []
    const entries: { id: string; hash: string; path: string; size: number; mtime: number }[] = []
    try {
      const files = await FileManager.readDirectory(this.cacheDir, true)
      for (const name of files) {
        const path = Path.join(this.cacheDir, name)
        try {
          if (!(await FileManager.isFile(path))) continue
          const stat = await FileManager.stat(path)

          const m = name.match(/^kugou_([0-9a-fA-F]+)\./)
          const hash = m ? m[1] : name.replace(/\.[^.]+$/, "")
          entries.push({ id: `kugou:${hash.toLowerCase()}`, hash, path, size: stat.size || 0, mtime: stat.modificationDate || 0 })
        } catch {

        }
      }
    } catch {

    }
    entries.sort((a, b) => b.mtime - a.mtime)
    return entries
  }

  async removeCacheByPath(path: string): Promise<void> {
    try {
      if (await FileManager.exists(path)) await FileManager.remove(path)
    } catch {

    }
  }

  getPrewarmPath(id: string, ext = "mp3"): string {
    const safe = id.replace(/[^a-zA-Z0-9._-]/g, "_")
    return Path.join(this.prewarmDir, `${safe}.${ext}`)
  }

  async beginPrewarmWrite(id: string, ext = "mp3"): Promise<string> {
    await FileManager.createDirectory(this.prewarmDir, true)
    const path = this.getPrewarmPath(id, ext)
    try {
      if (await FileManager.exists(path)) await FileManager.remove(path)
    } catch {

    }
    return path
  }

  async findPrewarmAudio(id: string): Promise<string | null> {
    for (const ext of ["mp3", "flac", "m4a", "aac", "wav", "ogg"]) {
      const path = this.getPrewarmPath(id, ext)
      if (await FileManager.exists(path)) return path
    }
    return null
  }

  async removePrewarmFile(path: string): Promise<void> {
    try {
      if (await FileManager.exists(path)) await FileManager.remove(path)
    } catch {

    }
  }

  async commitPrewarmToCache(id: string, prewarmPath: string): Promise<string> {
    await this.init()
    const ext = prewarmPath.match(/\.(\w+)$/)?.[1] ?? "mp3"
    const cachePath = this.getCachePath(id, ext)
    try {
      if (await FileManager.exists(cachePath)) {
        await FileManager.remove(prewarmPath)
        return cachePath
      }
      await FileManager.copyFile(prewarmPath, cachePath)
      await FileManager.remove(prewarmPath)
      await this.enforceCacheLimit()
      log.info(TAG, "预热文件转缓存: ", id, "→", cachePath.slice(-60))
      return cachePath
    } catch (e) {
      log.warn(TAG, "预热转缓存失败（忽略）:", id, e)
      return ""
    }
  }

  async beginCacheWrite(id: string, ext = "mp3"): Promise<string> {
    await this.init()
    const path = this.getCachePath(id, ext)
    await this.removeMediaFile(path)
    return path
  }

  async finishCacheWrite(path: string): Promise<string> {
    try {
      await this.enforceCacheLimit()
      return path
    } catch (e) {
      log.warn(TAG, "缓存容量清理失败（忽略）:", e)
      return path
    }
  }

  async writeCache(id: string, bytes: Uint8Array, ext = "mp3"): Promise<string> {
    const path = await this.beginCacheWrite(id, ext)
    try {
      await FileManager.writeAsBytes(path, bytes)
      return await this.finishCacheWrite(path)
    } catch (e) {
      await this.removeMediaFile(path)
      log.warn(TAG, "写缓存失败（忽略）:", id, e)
      return ""
    }
  }

  private async enforceCacheLimit(): Promise<void> {
    if (!(await FileManager.exists(this.cacheDir))) return
    try {
      const files = await FileManager.readDirectory(this.cacheDir, true)
      const entries: { path: string; size: number; mtime: number }[] = []
      let total = 0
      for (const name of files) {
        const path = Path.join(this.cacheDir, name)
        try {
          if (!(await FileManager.isFile(path))) continue
          const stat = await FileManager.stat(path)
          entries.push({ path, size: stat.size || 0, mtime: stat.modificationDate || 0 })
          total += stat.size || 0
        } catch {

        }
      }
      if (total <= KUWFileManager.MAX_CACHE_BYTES) return

      entries.sort((a, b) => a.mtime - b.mtime)
      for (const e of entries) {
        if (total <= KUWFileManager.MAX_CACHE_BYTES) break
        try {
          await FileManager.remove(e.path)
          total -= e.size
          log.info(TAG, "缓存超限，清理:", e.path, e.size, "字节")
        } catch {

        }
      }
    } catch (e) {
      log.warn(TAG, "缓存容量清理异常（忽略）:", e)
    }
  }

  async audioExists(id: string): Promise<boolean> {
    return (await this.findAudioPath(id)) !== null
  }

  async saveAudio(id: string, data: Uint8Array, ext = "mp3"): Promise<string> {
    const path = this.getAudioPath(id, ext)
    await FileManager.writeAsBytes(path, data)
    return path
  }

  async beginAudioWrite(id: string, ext = "mp3"): Promise<string> {
    const path = this.getAudioPath(id, ext)
    if (await FileManager.exists(path)) {
      try {
        await FileManager.remove(path)
      } catch {

      }
    }
    return path
  }

  async writeResponseStream(
    response: any,
    path: string,
    shouldContinue: () => boolean,
    onProgress?: (received: number) => void,
  ): Promise<number> {
    const reader = response.dataStream.getReader()
    let received = 0
    try {
      while (true) {
        if (!shouldContinue()) {
          await reader.cancel("媒体任务已取消")
          throw new Error("媒体任务已取消")
        }
        const { value, done } = await reader.read()
        if (done) break
        if (!value) continue
        if (!shouldContinue()) {
          await reader.cancel("媒体任务已取消")
          throw new Error("媒体任务已取消")
        }
        await FileManager.appendData(path, value)

        received += value.toUint8Array()?.length ?? 0
        onProgress?.(received)
      }
      return received
    } finally {
      reader.releaseLock()
    }
  }

  async appendMediaData(path: string, data: Data): Promise<void> {
    await FileManager.appendData(path, data)
  }

  async appendAudioChunk(path: string, bytes: Uint8Array): Promise<void> {
    const data = Data.fromUint8Array(bytes)
    if (!data) throw new Error("Failed to convert audio chunk to Data")
    await this.appendMediaData(path, data)
  }

  async removeMediaFile(path: string): Promise<void> {
    try {
      if (await FileManager.exists(path)) await FileManager.remove(path)
    } catch {

    }
  }

  async removeAudioAtPath(path: string): Promise<void> {
    await this.removeMediaFile(path)
  }

  private async downloadCoverBytes(url: string): Promise<Uint8Array | null> {
    try {
      const image = await UIImage.fromURL(url)
      if (image) {
        const thumb = image.preparingThumbnail({ width: 400, height: 400 }) ?? image
        const data = thumb.toJPEGData(0.9)
        const bytes = data?.toUint8Array()
        if (bytes && bytes.length > 0) return bytes
      }
    } catch {

    }

    try {
      const response = await request(url, { debugLabel: "kuw-cover" })
      if (!response.ok) return null
      const data = await response.data()
      return data.toUint8Array()
    } catch {
      return null
    }
  }

  async saveCoverFromUrl(id: string, url?: string): Promise<string | null> {
    if (!url) return null
    try {
      const bytes = await this.downloadCoverBytes(url)
      if (!bytes) return null

      await this.init()
      const path = this.getCoverPath(id)
      await FileManager.writeAsBytes(path, bytes)

      try {
        await FileManager.createDirectory(this.widgetCoverDir, true)
        await FileManager.writeAsBytes(this.getWidgetCoverPath(id), bytes)
      } catch {

      }
      return path
    } catch {
      return null
    }
  }

  async savePlaylistCoverImage(playlistId: string, image: UIImage): Promise<string | null> {
    try {
      const data = image.toJPEGData(0.85)
      const bytes = data?.toUint8Array() ?? null
      if (!bytes) return null
      await this.init()
      const path = this.getCoverPath(`pl_${playlistId}`)
      await FileManager.writeAsBytes(path, bytes)
      return path
    } catch (e) {
      log.warn("file", "保存歌单封面失败:", e)
      return null
    }
  }

  async removePlaylistCoverImage(playlistId: string): Promise<void> {
    try {
      const path = this.getCoverPath(`pl_${playlistId}`)
      if (await FileManager.exists(path)) await FileManager.remove(path)
    } catch (e) {
      log.warn("file", "删除歌单封面失败:", e)
    }
  }

  async ensureWidgetCover(id: string, url?: string): Promise<string> {
    if (!id) return ""

    try {
      await FileManager.createDirectory(this.widgetCoverDir, true)
    } catch {

    }

    const widgetPath = this.getWidgetCoverPath(id)
    if (await FileManager.exists(widgetPath)) return widgetPath

    const libraryPath = this.getCoverPath(id)
    if (await FileManager.exists(libraryPath)) {
      try {
        try {
          await FileManager.copyFile(libraryPath, widgetPath)
        } catch {
          const bytes = await FileManager.readAsBytes(libraryPath)
          await FileManager.writeAsBytes(widgetPath, bytes)
        }
        if (await FileManager.exists(widgetPath)) return widgetPath
      } catch {

      }
    }

    if (url) {
      try {
        const bytes = await this.downloadCoverBytes(url)
        if (bytes) {
          await FileManager.writeAsBytes(widgetPath, bytes)
          try {
            await this.init()
            await FileManager.writeAsBytes(this.getCoverPath(id), bytes)
          } catch {

          }
          if (await FileManager.exists(widgetPath)) return widgetPath
        }
      } catch {

      }
      await this.saveCoverFromUrl(id, url)
      if (await FileManager.exists(widgetPath)) return widgetPath
    }

    return ""
  }

  async removeTrackFiles(id: string): Promise<void> {
    const audio = await this.findAudioPath(id)
    if (audio) await FileManager.remove(audio)
    const cover = this.getCoverPath(id)
    if (await FileManager.exists(cover)) await FileManager.remove(cover)
  }

  async clearAllDownloads(): Promise<number> {
    let freed = 0
    freed += await this.removeDirectoryContents(this.audioDir)
    freed += await this.removeDirectoryContents(this.coverDir)
    await FileManager.createDirectory(this.audioDir, true)
    await FileManager.createDirectory(this.coverDir, true)
    return freed
  }

  async getStorageSize(): Promise<number> {
    const sizes = await Promise.all(
      [this.audioDir, this.coverDir].map((dir) => this.directorySize(dir)),
    )
    return sizes.reduce((a, b) => a + b, 0)
  }

  async getOnlineCacheSize(): Promise<number> {
    return this.directorySize(this.cacheDir)
  }

  async clearOnlinePlaybackCache(): Promise<number> {
    let freed = 0
    freed += await this.removeDirectoryContents(this.cacheDir)
    await FileManager.createDirectory(this.cacheDir, true)
    return freed
  }

  private async directorySize(dir: string): Promise<number> {
    if (!(await FileManager.exists(dir))) return 0
    try {
      const files = await FileManager.readDirectory(dir, true)
      const sizes = await Promise.all(
        files.map(async (file) => {
          const path = Path.join(dir, file)
          try {
            if (await FileManager.isFile(path)) {
              const stat = await FileManager.stat(path)
              return stat.size || 0
            }
          } catch {

          }
          return 0
        }),
      )
      return sizes.reduce((a, b) => a + b, 0)
    } catch {
      return 0
    }
  }

  private async removeDirectoryContents(dir: string): Promise<number> {
    if (!(await FileManager.exists(dir))) return 0
    let freed = 0
    try {
      const entries = await FileManager.readDirectory(dir)
      for (const entry of entries) {
        const path = Path.join(dir, entry)
        try {
          if (await FileManager.isFile(path)) {
            const stat = await FileManager.stat(path)
            freed += stat.size || 0
          }
          await FileManager.remove(path)
        } catch {

        }
      }
    } catch {

    }
    return freed
  }
}

export const fileManager = new KUWFileManager()
