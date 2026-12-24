import { log } from "../../core/logging/logger"
import { Track } from "../../domain/music/models"

const TAG = "dislike"
const STORAGE_KEY = "kuw_disliked_tracks"

export interface DislikedTrackItem {
  id: string
  hash?: string
  albumAudioId?: string
  title: string
  artist: string
  time: number
}

class DislikeService {
  private dislikedMap = new Map<string, DislikedTrackItem>()
  private nameKeys = new Set<string>()
  private initialized = false

  init() {
    if (this.initialized) return
    try {
      const list = Storage.get<DislikedTrackItem[]>(STORAGE_KEY)
      if (Array.isArray(list)) {
        list.forEach((item) => {
          if (item?.id) this.dislikedMap.set(item.id, item)
          if (item?.hash) this.dislikedMap.set(item.hash, item)
          if (item?.albumAudioId && item.albumAudioId !== "0") this.dislikedMap.set(item.albumAudioId, item)
          if (item?.title && item?.artist) {
            this.nameKeys.add(`${item.title}|${item.artist}`)
          }
        })
      }
      this.initialized = true
      log.info(TAG, "加载不喜欢歌曲黑名单完成，记录数:", this.dislikedMap.size)
    } catch (e) {
      log.warn(TAG, "加载不喜欢歌曲黑名单异常:", e)
    }
  }

  isDisliked(track: Track | { id?: string; hash?: string; albumAudioId?: string; title?: string; artist?: string } | null | undefined): boolean {
    if (!track) return false
    this.init()
    if (track.id && this.dislikedMap.has(track.id)) return true
    if (track.hash && this.dislikedMap.has(track.hash)) return true
    if (track.albumAudioId && track.albumAudioId !== "0" && this.dislikedMap.has(track.albumAudioId)) return true
    if (track.title && track.artist && this.nameKeys.has(`${track.title}|${track.artist}`)) return true
    return false
  }

  dislike(track: Track) {
    this.init()
    const item: DislikedTrackItem = {
      id: track.id,
      hash: track.hash,
      albumAudioId: track.albumAudioId,
      title: track.title,
      artist: track.artist,
      time: Date.now(),
    }
    if (track.id) this.dislikedMap.set(track.id, item)
    if (track.hash) this.dislikedMap.set(track.hash, item)
    if (track.albumAudioId && track.albumAudioId !== "0") this.dislikedMap.set(track.albumAudioId, item)
    if (track.title && track.artist) this.nameKeys.add(`${track.title}|${track.artist}`)
    this.persist()
    log.info(TAG, "标记不喜欢歌曲:", track.title, track.id)
  }

  undislike(track: Track) {
    this.init()
    if (track.id) this.dislikedMap.delete(track.id)
    if (track.hash) this.dislikedMap.delete(track.hash)
    if (track.albumAudioId && track.albumAudioId !== "0") this.dislikedMap.delete(track.albumAudioId)
    if (track.title && track.artist) this.nameKeys.delete(`${track.title}|${track.artist}`)
    this.persist()
    log.info(TAG, "取消不喜欢歌曲:", track.title, track.id)
  }

  toggle(track: Track): boolean {
    if (this.isDisliked(track)) {
      this.undislike(track)
      return false
    } else {
      this.dislike(track)
      return true
    }
  }

  getDislikedCount(): number {
    this.init()
    return new Set(this.dislikedMap.values()).size
  }

  private persist() {
    try {
      const uniqueItems = Array.from(new Set(this.dislikedMap.values()))
      Storage.set(STORAGE_KEY, uniqueItems)
    } catch (e) {
      log.warn(TAG, "持久化不喜欢歌曲列表异常:", e)
    }
  }
}

export const dislikeService = new DislikeService()
