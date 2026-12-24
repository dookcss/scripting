import type { PlaylistItem } from "./api"
import { LIKE_DIR_ID } from "./config"

const LIKED_PLAYLIST_NAME = "我喜欢"

export function findLikedPlaylist(items: readonly PlaylistItem[], dissidHint?: string): PlaylistItem | undefined {
  const ownPlaylists = items.filter(item => item.isMine && item.dissid)
  const byDirId = ownPlaylists.find(item => item.dirId === LIKE_DIR_ID)
  if (byDirId) return byDirId

  const byKnownId = dissidHint ? ownPlaylists.find(item => item.dissid === dissidHint) : undefined
  if (byKnownId) return byKnownId

  const byName = ownPlaylists.filter(item => item.dirId === undefined && item.name.trim() === LIKED_PLAYLIST_NAME)
  return byName.length === 1 ? byName[0] : undefined
}
