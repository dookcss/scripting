import { Session } from "../../domain/account/session"
import { Track, normalizeImageUrl } from "../../domain/music/models"
import { getAlbumSongs, AlbumSong } from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { trackIdFromHash } from "../../domain/music/models"

export interface AlbumSongTrack extends Track {

  albumIndex: number
}

function trackFromAlbumSong(song: AlbumSong, index: number): AlbumSongTrack {
  const hash = (song.hash || "").toUpperCase()
  return {
    id: trackIdFromHash(hash || String(index)),
    hash,

    albumAudioId:
      song.album_audio_id !== undefined
        ? String(song.album_audio_id)
        : song.audio_id !== undefined
          ? String(song.audio_id)
          : "0",
    title: song.audio_name || "未知歌曲",
    artist: song.author_name || "未知歌手",
    album: song.album_name || "未知专辑",
    duration: Math.round(Number(song.duration || 0) / 1000),
    coverUrl: normalizeImageUrl(song.union_cover?.replace("{size}", "200")),
    isDownloaded: false,
    addedAt: Date.now(),
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
    albumIndex: index,
  }
}

export const albumService = {

  async loadSongs(
    session: Session | null,
    albumId: number | string
  ): Promise<{ total: number; songs: AlbumSongTrack[] }> {
    const ctx = getSharedDeviceContext()
    const result = await getAlbumSongs(
      ctx,
      session?.userid ?? "0",
      session?.token ?? "",
      albumId,
      1,
      50
    )
    return {
      total: result?.total ?? 0,
      songs: (result?.songs ?? []).map((s, i) => trackFromAlbumSong(s, i)),
    }
  },
}
