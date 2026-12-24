import { Button, HStack, Image, ScrollView, Spacer, Text, VStack, useEffect, useState } from "scripting"
import { log } from "../../../core/logging/logger"
import { Track, SearchPlaylist, normalizeImageUrl } from "../../../domain/music/models"
import { player } from "../../../features/player/player"
import { libraryService } from "../../../features/library/library_service"
import { loadSpecialPlaylist, SpecialPlaylistInfo } from "../../../features/discovery/discovery_service"
import { ErrorView } from "../../components/error_view"
import { TrackListSkeleton } from "../../components/skeleton"
import { TrackRow } from "../../components/track_row"
import { TrackListHeader } from "../../components/track_list_header"
import { ACCENT } from "../../theme/theme"

export function SpecialPlaylistDetail({ playlist }: { playlist: SearchPlaylist }) {
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [info, setInfo] = useState<SpecialPlaylistInfo | null>(null)

  const [isLiked, setIsLiked] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [result, liked] = await Promise.all([
        loadSpecialPlaylist(playlist.gid, playlist.suid, playlist.specialid),
        libraryService.isFavoritePlaylist(playlist.specialid),
      ])
      setIsLiked(liked)
      if (result) {
        setInfo(result.info)
        setTracks(result.tracks)
        setHasMore(result.tracks.length < result.total)
      } else {
        setError("获取歌单曲目失败")
      }
    } catch {
      setError("加载失败，请稍后重试")
    } finally {
      setLoading(false)
    }
  }

  const loadMore = async () => {
    if (loadingMore) return
    setLoadingMore(true)
    try {
      const result = await loadSpecialPlaylist(
        playlist.gid,
        playlist.suid,
        playlist.specialid,
        tracks.length
      )
      if (result) {
        setTracks((prev) => [...prev, ...result.tracks])
        setHasMore(tracks.length + result.tracks.length < result.total)
      }
    } catch (e) {
      log.warn("special", "加载更多失败:", e)
    } finally {
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    void load()
  }, [playlist.specialid])

  const handleToggleLike = async () => {
    try {
      const enriched = await libraryService.ensurePlaylistCover(playlist)
      const next = await libraryService.toggleFavoritePlaylist(enriched)
      setIsLiked(next)
    } catch (e) {
      log.error("special", "收藏操作异常:", e)
      await Dialog.alert({ title: "提示", message: "收藏操作失败，请重试" })
    }
  }

  const displayName = info?.name || playlist.name
  const coverPic = normalizeImageUrl((info?.pic || playlist.img || "").replace("{size}", "400")) ?? ""
  const totalCount = info?.count || playlist.songCount

  return (
    <ScrollView navigationTitle={displayName} toolbar={{
      topBarTrailing: [
        <Button
          key="collect"
          title={isLiked ? "已收藏" : "收藏"}
          tint={isLiked ? "#ff3b30" : ACCENT}
          action={() => void handleToggleLike()}
        />,
      ],
    }}>
      {loading ? (
        <TrackListSkeleton title="精选歌曲" />
      ) : error ? (
        <VStack padding={{ top: 20 }} frame={{ maxWidth: "infinity" }}>
          <ErrorView message={error} onRetry={() => void load()} />
        </VStack>
      ) : (
        <VStack spacing={0} padding={{ bottom: 110 }}>
          <VStack spacing={12} padding={{ horizontal: 16, vertical: 12 }}>
            <HStack spacing={14} alignment="top">
              {coverPic ? (
                <Image
                  imageUrl={coverPic}
                  resizable={true}
                  scaleToFill={true}
                  frame={{ width: 120, height: 120 }}
                  clipShape={{ type: "rect", cornerRadius: 8 }}
                  placeholder={
                    <VStack
                      frame={{ width: 120, height: 120 }}
                      background="quaternarySystemFill"
                      clipShape={{ type: "rect", cornerRadius: 8 }}
                      alignment="center"
                    >
                      <Image systemName="music.note.list" font={32} foregroundStyle="tertiaryLabel" />
                    </VStack>
                  }
                />
              ) : (
                <VStack
                  frame={{ width: 120, height: 120 }}
                  background="quaternarySystemFill"
                  clipShape={{ type: "rect", cornerRadius: 8 }}
                  alignment="center"
                >
                  <Image systemName="music.note.list" font={32} foregroundStyle="tertiaryLabel" />
                </VStack>
              )}
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font="title3" fontWeight="bold" lineLimit={2}>{displayName}</Text>
                {info?.list_create_username ? (
                  <Text font="subheadline" foregroundStyle="secondaryLabel">
                    创建者 {info.list_create_username}
                  </Text>
                ) : null}
                {info?.tags ? (
                  <Text font="caption" foregroundStyle={ACCENT}>{info.tags}</Text>
                ) : null}
                <HStack spacing={12}>
                  <Text font="caption" foregroundStyle="tertiaryLabel">{totalCount} 首</Text>
                  {Number(info?.collect_total || 0) > 0 ? (
                    <Text font="caption" foregroundStyle="tertiaryLabel">{info?.collect_total}人已收藏</Text>
                  ) : null}
                </HStack>
                {info?.intro ? (
                  <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={3}>{info.intro}</Text>
                ) : null}
              </VStack>
            </HStack>
          </VStack>

          {tracks.length > 0 ? (
            <>
              <TrackListHeader title={`${displayName}`} icon="music.note.list" tracks={tracks} />
              {tracks.map((track, idx) => (
                <TrackRow key={`sp-${track.id}-${idx}`} track={track} />
              ))}
              {hasMore ? (
                <HStack frame={{ maxWidth: "infinity" }} padding={{ vertical: 14 }}>
                  <Spacer />
                  <Button
                    buttonStyle="bordered"
                    tint={ACCENT}
                    action={() => void loadMore()}
                  >
                    <Text font="subheadline" foregroundStyle={ACCENT}>
                      {loadingMore ? "加载中…" : `加载更多（${tracks.length}/${totalCount}）`}
                    </Text>
                  </Button>
                  <Spacer />
                </HStack>
              ) : null}
            </>
          ) : (
            <VStack alignment="center" spacing={12} padding={{ top: 40 }} frame={{ maxWidth: "infinity" }}>
              <Image systemName="music.note" font={40} foregroundStyle="quaternaryLabel" />
              <Text foregroundStyle="secondaryLabel">暂无歌曲</Text>
            </VStack>
          )}
        </VStack>
      )}
    </ScrollView>
  )
}
