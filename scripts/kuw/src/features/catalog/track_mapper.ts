import { Track, trackIdFromHash, normalizeImageUrl } from "../../domain/music/models"
import {
  AuthorAudio,
  CardSong,
  KugouTrackItem,
  PlayHistoryItem,
  RankSong,
  RecommendSong,
  SearchCandidate,
  SpecialPlaylistSong,
} from "../../infrastructure/kugou/api"

export function trackFromSearch(candidate: SearchCandidate, extras: Partial<Track> = {}): Track {
  const hash = candidate.id.toUpperCase()
  return {
    id: trackIdFromHash(hash),
    hash,

    albumAudioId: candidate.albumAudioId ?? "0",
    title: candidate.song,
    artist: candidate.singer,
    album: candidate.album || "未知专辑",
    duration: Math.round((candidate.duration || 0) / 1000),
    isDownloaded: extras.isDownloaded ?? false,
    addedAt: extras.addedAt ?? Date.now(),
    playCount: extras.playCount ?? 0,
    isFavorite: extras.isFavorite ?? false,
    provider: "kugou",

    coverUrl: normalizeImageUrl(candidate.coverUrl?.replace("{size}", "400") ?? extras.coverUrl),

  }
}

export function trackFromRecommend(song: RecommendSong, extras: Partial<Track> = {}): Track {
  const hash = song.hash || ""
  const good = song.relate_goods?.find((g) => g.trans_param?.union_cover)
  const audioGood = song.relate_goods?.find((g) => g.album_audio_id)
  const cover = good?.trans_param?.union_cover
  return {
    id: trackIdFromHash(hash),
    hash,

    albumAudioId: audioGood?.album_audio_id !== undefined
      ? String(audioGood.album_audio_id)
      : song.album_id ?? "0",
    title: song.official_songname || song.songname || song.filename?.split(" - ")[1] || "未知歌曲",
    artist: song.singerinfo?.[0]?.name || song.filename?.split(" - ")[0] || "未知歌手",
    album: "未知专辑",
    duration: Math.round((song.time_length || 0) / 1000),
    coverUrl: normalizeImageUrl(cover?.replace("{size}", "400") ?? extras.coverUrl),
    isDownloaded: extras.isDownloaded ?? false,
    addedAt: extras.addedAt ?? Date.now(),
    playCount: extras.playCount ?? 0,
    isFavorite: extras.isFavorite ?? false,
    provider: "kugou",
    trackerAuth: song.tracker_info?.auth,
    trackerModuleId: song.tracker_info?.module_id,
    trackerOpenTime: song.tracker_info?.open_time,
  }
}

export function trackFromCardSong(song: CardSong, extras: Partial<Track> = {}): Track {
  const hash = (song.audio_info?.hash || song.hash || "").toUpperCase()
  const cover =
    song.audio_info?.trans_param?.union_cover ||
    song.album_info?.sizable_cover ||
    song.cover_pic ||
    song.user_pic
  return {
    id: trackIdFromHash(hash || song.hash || "0"),
    hash,

    albumAudioId:
      song.album_audio_id !== undefined
        ? String(song.album_audio_id)
        : song.mixsongid !== undefined
          ? String(song.mixsongid)
          : "0",
    title: song.ori_audio_name || "未知歌曲",
    artist: song.author_name || "未知歌手",
    album: song.album_info?.album_name || "未知专辑",
    duration: Math.round(Number(song.audio_info?.timelength || song.audio_info?.timelength_128 || 0) / 1000),
    coverUrl: normalizeImageUrl(cover?.replace("{size}", "400") ?? extras.coverUrl),
    isDownloaded: extras.isDownloaded ?? false,
    addedAt: extras.addedAt ?? Date.now(),
    playCount: extras.playCount ?? 0,
    isFavorite: extras.isFavorite ?? false,
    provider: "kugou",
    trackerAuth: song.tracker_info?.auth,
    trackerModuleId: song.tracker_info?.module_id !== undefined ? Number(song.tracker_info.module_id) : undefined,
    trackerOpenTime: song.tracker_info?.open_time !== undefined ? String(song.tracker_info.open_time) : undefined,
  }
}

export function trackFromAuthorAudio(audio: AuthorAudio, extras: Partial<Track> = {}): Track {
  const hash = (audio.audio_info?.hash || "").toUpperCase()
  const cover = audio.album_info?.cover
  return {
    id: trackIdFromHash(hash || "0"),
    hash,

    albumAudioId:
      audio.album_audio_id !== undefined
        ? String(audio.album_audio_id)
        : audio.audio_id !== undefined
          ? String(audio.audio_id)
          : "0",
    title: audio.audio_name || "未知歌曲",
    artist: audio.author_name || "未知歌手",
    album: audio.album_info?.album_name || "未知专辑",
    duration: Math.round(Number(audio.audio_info?.timelength || 0) / 1000),
    coverUrl: normalizeImageUrl(cover?.replace("{size}", "400") ?? extras.coverUrl),
    isDownloaded: extras.isDownloaded ?? false,
    addedAt: extras.addedAt ?? Date.now(),
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
  }
}

export function trackFromRankSong(song: RankSong, extras: Partial<Track> = {}): Track {
  const hash = (song.hash || "").toUpperCase()
  return {
    id: trackIdFromHash(hash || "0"),
    hash,

    albumAudioId:
      song.album_audio_id !== undefined
        ? String(song.album_audio_id)
        : song.audio_id !== undefined
          ? String(song.audio_id)
          : song.album_id !== undefined
            ? String(song.album_id)
            : "0",
    title: song.songname || song.filename?.split(" - ")[1] || "未知歌曲",
    artist: song.author_name || song.filename?.split(" - ")[0] || "未知歌手",
    album: song.album_name || "未知专辑",
    duration: Math.round(Number(song.timelength || 0) / 1000),

    coverUrl: normalizeImageUrl(song.album_sizable_cover?.replace("{size}", "200") ?? extras.coverUrl),
    isDownloaded: false,
    addedAt: Date.now(),
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
  }
}

export function trackFromKugouItem(item: KugouTrackItem, extras: Partial<Track> = {}): Track {  const hash = item.hash.toUpperCase()
  const name = item.filename || item.name || ""
  return {
    id: trackIdFromHash(hash),
    hash,

    albumAudioId: item.audio_id !== undefined ? String(item.audio_id) : item.album_id ?? "0",
    title: name.split(" - ")[1] || name,
    artist: name.split(" - ")[0] || "未知歌手",
    album: "未知专辑",
    duration: Math.round((item.timelen || 0) / 1000),
    coverUrl: normalizeImageUrl(item.trans_param?.union_cover?.replace("{size}", "400") ?? extras.coverUrl),
    isDownloaded: extras.isDownloaded ?? false,
    addedAt: extras.addedAt ?? Date.now(),
    playCount: extras.playCount ?? 0,
    isFavorite: extras.isFavorite ?? false,
    provider: "kugou",
  }
}

export function trackFromPlayHistory(item: PlayHistoryItem): Track {
  return {
    id: trackIdFromHash(item.hash),
    hash: item.hash,
    albumAudioId: String(item.mixsongid ?? "0"),
    title: item.info?.name || item.filename?.split(" - ")[1] || "未知歌曲",
    artist: item.info?.singername || item.filename?.split(" - ")[0] || "未知歌手",
    album: "未知专辑",
    duration: 0,
    coverUrl: normalizeImageUrl(item.info?.cover?.replace("{size}", "400")),
    isDownloaded: false,
    addedAt: (item.ot || 0) * 1000,
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
  }
}

export function trackFromSpecialPlaylistSong(song: SpecialPlaylistSong): Track {

  const rawHash = (song.hash || "").toUpperCase()
  const albumAudioId = song.mixsongid || song.add_mixsongid || song.audio_id || 0
  const hash = rawHash || (albumAudioId ? `mx${albumAudioId}` : `sp-${song.sort}-${song.name}`)
  return {
    id: trackIdFromHash(hash),
    hash,
    albumAudioId: String(albumAudioId),
    title: song.name || "未知歌曲",
    artist: song.singerinfo?.[0]?.name || "未知歌手",
    album: song.albuminfo?.name || "未知专辑",
    duration: Math.round((song.timelen || 0) / 1000),
    coverUrl: normalizeImageUrl(song.trans_param?.union_cover?.replace("{size}", "400")),
    isDownloaded: false,
    addedAt: Date.now(),
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
  }
}

export { hashFromTrackId, trackIdFromHash } from "../../domain/music/models"
export type { PlaylistLocal, Track } from "../../domain/music/models"
