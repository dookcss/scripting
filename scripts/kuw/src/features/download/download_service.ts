import { AbortController } from "scripting"
import { Track } from "../../domain/music/models"
import { log } from "../../core/logging/logger"
import {
  getDownloadUrl,
  getPlayUrl,
  getRemainQuota,
  buyResVip,
  DownloadQuota,
} from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { fileManager } from "../../infrastructure/files/file_manager"
import { database } from "../../infrastructure/persistence/music_database"
import { sessionGet } from "../../infrastructure/persistence/session_bus"
import { isRequestAborted, MEDIA_REQUEST_TIMEOUT_SECONDS, request } from "../../infrastructure/network/request"

export type DownloadState = "idle" | "downloading" | "done" | "error"

export type DownloadTask = {
  trackId: string
  state: DownloadState

  received: number

  total: number
  error?: string
}

type Listener = (tasks: Map<string, DownloadTask>) => void

class DownloadService {
  private tasks = new Map<string, DownloadTask>()
  private listeners: Listener[] = []
  private quota: DownloadQuota | null = null

  private quotaUserid: string | null = null

  private controllers = new Map<string, AbortController>()

  on(listener: Listener): () => void {
    this.listeners.push(listener)
    listener(this.tasks)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  private emit() {
    this.listeners.forEach((l) => l(this.tasks))
  }

  private setTask(trackId: string, patch: Partial<DownloadTask>) {
    const cur = this.tasks.get(trackId) ?? { trackId, state: "idle", received: 0, total: 0 }
    this.tasks.set(trackId, { ...cur, ...patch })
    this.emit()
  }

  getTask(trackId: string): DownloadTask | undefined {
    return this.tasks.get(trackId)
  }

  async getQuota(force = false): Promise<DownloadQuota | null> {
    const session = sessionGet<{ userid: string; token: string }>("kuw_session")
    if (!session?.userid || !session.token) return null
    if (this.quota && !force && this.quotaUserid === session.userid) return this.quota
    const ctx = getSharedDeviceContext()
    this.quota = await getRemainQuota(ctx, session.userid, session.token)
    this.quotaUserid = session.userid
    return this.quota
  }

  async refreshQuota(): Promise<DownloadQuota | null> {
    this.invalidateQuota()
    return this.getQuota(true)
  }

  private invalidateQuota() {
    this.quota = null
    this.quotaUserid = null
  }

  async download(track: Track): Promise<DownloadTask> {
    const existing = this.tasks.get(track.id)
    if (existing && (existing.state === "downloading" || existing.state === "done")) {
      return existing
    }

    if (await fileManager.audioExists(track.id)) {
      const task: DownloadTask = { trackId: track.id, state: "done", received: 0, total: 0 }
      this.tasks.set(track.id, task)
      this.emit()
      return task
    }

    this.setTask(track.id, { state: "downloading", received: 0, total: 0, error: undefined })
    const controller = new AbortController()
    this.controllers.set(track.id, controller)

    const session = sessionGet<{ userid: string; token: string }>("kuw_session")
    const ctx = getSharedDeviceContext()
    const userid = session?.userid ?? "0"
    const token = session?.token ?? ""

    let outputPath = ""
    try {

      const quality = getDownloadQuality()
      let result = await getDownloadUrl(ctx, track.hash, track.albumAudioId, quality, userid, token)
      let url = result?.url?.[0]

      if (!url) {
        log.warn("download", "download 直链被拒，降级用 play 直链:", track.title)
        const playResult = await getPlayUrl(ctx, track.hash, track.albumAudioId, quality, userid, token)
        url = playResult?.url?.[0]
      }
      if (!url) {
        throw new Error("未获取到下载直链")
      }
      log.info("download", "下载开始:", track.title, "url=", url.slice(0, 120))

      const ext = url.includes(".flac") ? "flac" : url.includes(".m4a") ? "m4a" : url.includes(".aac") ? "aac" : url.includes(".wav") ? "wav" : "mp3"
      outputPath = await fileManager.beginAudioWrite(track.id, ext)

      const response = await request(url, {
        timeout: MEDIA_REQUEST_TIMEOUT_SECONDS,
        signal: controller.signal,
        debugLabel: "kuw-download",
      })
      if (!response.ok) {
        throw new Error(`下载失败 HTTP ${response.status}`)
      }
      const headerTotal = Number(response.headers?.get?.("content-length") ?? 0)
      const total = (response.expectedContentLength ?? headerTotal) || 0
      this.setTask(track.id, { total })
      const received = await fileManager.writeResponseStream(
        response,
        outputPath,
        () => !controller.signal.aborted,
        (written) => this.setTask(track.id, { received: written, total: total || written }),
      )
      if (received <= 0) throw new Error("下载内容为空")
      if (controller.signal.aborted) throw new Error("下载已取消")

      await database.markDownloaded(track.id, received, outputPath)

      try {
        if (session?.userid && session.token) {
          const trackInfo = { hash: track.hash, albumAudioId: track.albumAudioId, title: track.title, artist: track.artist }
          await buyResVip(ctx, session.userid, session.token, trackInfo, Number(track.albumAudioId) || 0)
          this.invalidateQuota()
        }
      } catch (e) {
        log.warn("download", "消耗配额失败（忽略）:", e)
      }

      this.setTask(track.id, { state: "done" })
      log.info("download", "下载完成:", track.title, received, "字节")
      return this.tasks.get(track.id)!
    } catch (e) {
      if (outputPath) await fileManager.removeAudioAtPath(outputPath)
      if (controller.signal.aborted || isRequestAborted(e)) {
        log.info("download", "下载已取消:", track.title)
        const task = this.tasks.get(track.id) ?? { trackId: track.id, state: "idle" as const, received: 0, total: 0 }
        return task
      }
      const message = e instanceof Error ? e.message : String(e)
      log.error("download", "下载失败:", track.title, message)
      this.setTask(track.id, { state: "error", error: message })
      return this.tasks.get(track.id)!
    } finally {
      if (this.controllers.get(track.id) === controller) this.controllers.delete(track.id)
    }
  }

  async remove(trackId: string): Promise<void> {
    this.controllers.get(trackId)?.abort("用户删除下载")
    this.controllers.delete(trackId)
    await fileManager.removeTrackFiles(trackId)
    try {
      await database.clearDownloadFlag(trackId)
    } catch (e) {
      log.warn("download", "清除下载标记失败:", e)
    }
    this.tasks.delete(trackId)
    this.emit()
  }
}

function getDownloadQuality(): "128" | "320" | "high" | "flac" {
  return getPlaybackQuality()
}

function getPlaybackQuality(): "128" | "320" | "high" | "flac" {

  return (Storage.get("kuw_quality") ?? "320") as "128" | "320" | "high" | "flac"
}

export const downloadService = new DownloadService()
