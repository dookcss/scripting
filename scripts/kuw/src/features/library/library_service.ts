import { PlaylistLocal, SearchPlaylist, Track, normalizeImageUrl } from "../../domain/music/models"
import {
  getPlaylistTracks,
  getPlayHistory,
  getUserPlaylists,
  getSpecialPlaylistTracks,
  KugouPlaylist,
} from "../../infrastructure/kugou/api"
import { log } from "../../core/logging/logger"

export type { KugouPlaylist } from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { database } from "../../infrastructure/persistence/music_database"
import { sessionGet } from "../../infrastructure/persistence/session_bus"
import { fileManager } from "../../infrastructure/files/file_manager"
import { trackFromKugouItem, trackFromPlayHistory } from "../catalog/track_mapper"

function credentials(): { userid: string; token: string } | null {
  return sessionGet<{ userid: string; token: string }>("kuw_session")
}

export const libraryService = {
  getFavorites: (): Promise<Track[]> => database.getFavorites(),
  getRecentTracks: (): Promise<Track[]> => database.getRecentTracks(),
  getDownloaded: (): Promise<Track[]> => database.getDownloaded(),
  getLocalPlaylists: (): Promise<PlaylistLocal[]> => database.getPlaylists(),
  getLocalPlaylistTracks: (id: string): Promise<Track[]> => database.getPlaylistTracks(id),
  createPlaylist: (name: string): Promise<PlaylistLocal> => database.createPlaylist(name),
  deletePlaylist: (id: string): Promise<void> => database.deletePlaylist(id),

  setPlaylistCover: async (playlistId: string, image: UIImage): Promise<string | null> => {
    const path = await fileManager.savePlaylistCoverImage(playlistId, image)
    if (path) {
      await database.updatePlaylistCover(playlistId, path)
      log.info("library", "歌单封面已设置:", playlistId, path)
    }
    return path
  },

  removePlaylistCover: async (playlistId: string): Promise<void> => {
    await fileManager.removePlaylistCoverImage(playlistId)
    await database.updatePlaylistCover(playlistId, null)
    log.info("library", "歌单封面已移除:", playlistId)
  },

  addToPlaylist: async (playlistId: string, track: Track): Promise<void> => {
    await database.upsertTrack(track)
    await database.addToPlaylist(playlistId, track.id)
  },
  getTrack: (id: string): Promise<Track | null> => database.getTrack(id),
  toggleFavorite: (id: string): Promise<boolean> => database.toggleFavorite(id),

  toggleFavoriteFor: (track: Track): Promise<boolean> => database.toggleFavoriteFor(track),

  toggleFavoritePlaylist: (playlist: SearchPlaylist): Promise<boolean> =>
    database.toggleFavoritePlaylist(playlist),

  async ensurePlaylistCover(playlist: SearchPlaylist): Promise<SearchPlaylist> {
    if (playlist.img) return playlist
    if (!playlist.gid || !playlist.suid) return playlist
    try {
      const result = await getSpecialPlaylistTracks(
        getSharedDeviceContext(),
        playlist.gid,
        playlist.suid,
        playlist.specialid,
        0,
        1,
      )
      const pic = result?.info?.pic
      if (pic) {
        const img = normalizeImageUrl(pic.replace("{size}", "400")) ?? ""
        log.info("library", "歌单封面补全:", playlist.name, "img=", img.slice(0, 60))
        return { ...playlist, img }
      }
    } catch (e) {
      log.warn("library", "歌单封面补全失败:", playlist.name, e)
    }
    return playlist
  },

  async getFavoritePlaylistsWithCover(): Promise<SearchPlaylist[]> {
    const list = await database.getFavoritePlaylists()
    for (const p of list) {
      if (p.img) continue
      log.info("library", "收藏歌单封面补全:", p.name)
      try {
        const fixed = await libraryService.ensurePlaylistCover(p)
        if (fixed.img) {
          p.img = fixed.img
          try {
            await database.updateFavoritePlaylistImg(p.specialid, fixed.img)
          } catch (e) {
            log.warn("library", "封面回写失败(忽略):", p.name, e)
          }
        }
      } catch (e) {

        log.warn("library", "封面补全失败(忽略):", p.name, e)
      }
    }
    return list
  },

  async getFavoritePlaylists(): Promise<SearchPlaylist[]> {
    return database.getFavoritePlaylists()
  },
  isFavoritePlaylist: (specialid: number): Promise<boolean> =>
    database.isFavoritePlaylist(specialid),
  removeFavoritePlaylist: (specialid: number): Promise<void> =>
    database.removeFavoritePlaylist(specialid),

  async getCloudPlaylists(): Promise<KugouPlaylist[]> {
    const session = credentials()
    if (!session) return []
    return getUserPlaylists(getSharedDeviceContext(), session.userid, session.token)
  },

  async getCloudPlaylistTracks(playlist: KugouPlaylist): Promise<Track[]> {
    const session = credentials()
    if (!session) return []

    const listId = playlist.listid ?? playlist.list_create_listid
    log.info("library", "云歌单歌曲: name=", playlist.name, "listid=", listId, "list_create_listid=", playlist.list_create_listid, "gid=", playlist.list_create_gid)
    const items = await getPlaylistTracks(
      getSharedDeviceContext(),
      listId,
      session.userid,
      session.token,
      playlist.list_create_gid,
    )
    return items.map((item) => trackFromKugouItem(item))
  },

  async getCloudHistory(): Promise<Track[]> {
    const session = credentials()
    if (!session) return []
    const items = await getPlayHistory(
      getSharedDeviceContext(),
      session.userid,
      session.token,
    )
    return items.filter((item) => item.hash).map(trackFromPlayHistory)
  },

  async getCacheSummary(): Promise<{ count: number; bytes: number }> {
    const entries = await fileManager.listCacheEntries()
    let bytes = 0
    for (const e of entries) bytes += e.size
    return { count: entries.length, bytes }
  },

  async getCacheTracks(): Promise<{
    tracks: Track[]
    paths: Record<string, { path: string; size: number }>
    totalBytes: number
  }> {
    const entries = await fileManager.listCacheEntries()
    const tracks: Track[] = []
    const paths: Record<string, { path: string; size: number }> = {}
    let totalBytes = 0
    for (const e of entries) {
      totalBytes += e.size
      paths[e.id] = { path: e.path, size: e.size }
      const known = await database.getTrack(e.id)
      if (known) {
        tracks.push(known)
      } else {
        tracks.push({
          id: e.id,
          hash: e.hash,
          albumAudioId: "0",
          title: "未知歌曲",
          artist: "缓存文件",
          album: "",
          duration: 0,
          coverUrl: undefined,
          isDownloaded: false,
          addedAt: e.mtime,
          playCount: 0,
          isFavorite: false,
          provider: "kugou",
        })
      }
    }
    return { tracks, paths, totalBytes }
  },

  removeCacheByPath: (path: string): Promise<void> => fileManager.removeCacheByPath(path),
  clearOnlinePlaybackCache: (): Promise<number> => fileManager.clearOnlinePlaybackCache(),
}
