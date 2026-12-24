export type Track = {
  id: string
  hash: string
  albumAudioId: string
  title: string
  artist: string
  album: string
  duration: number
  coverUrl?: string
  audioUrl?: string
  isDownloaded: boolean
  fileSize?: number
  addedAt: number
  playCount: number
  lastPlayedAt?: number
  isFavorite: boolean
  provider: "kugou"
  isVip?: boolean
  trackerAuth?: string
  trackerModuleId?: number
  trackerOpenTime?: string
  lyricId?: string
  lyricAccesskey?: string
}

export type PlaylistLocal = {
  id: string
  name: string
  cover?: string
  createdAt: number
  updatedAt: number
  musicCount: number
}

export type SearchPlaylist = {
  specialid: number
  name: string
  songCount: number
  img: string
  intro: string
  nickname: string
  suid: string
  playCount: string
  totalPlayCount: string
  collectCount: string
  publishTime: string
  highQuality: boolean
  gid: string
}

export function trackIdFromHash(hash: string): string {
  return `kugou:${hash.toLowerCase()}`
}

export function hashFromTrackId(id: string): string {
  return id.startsWith("kugou:") ? id.slice("kugou:".length) : id
}

export function normalizeImageUrl(url?: string): string | undefined {
  if (!url) return undefined
  return url.replace(/^http:\/\//i, "https://")
}
