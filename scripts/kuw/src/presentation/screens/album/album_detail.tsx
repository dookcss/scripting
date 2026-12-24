import { Button, HStack, Image, ScrollView, Spacer, Text, VStack, useEffect, useState } from "scripting"
import { log } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { AlbumSongTrack, albumService } from "../../../features/album/album_service"
import { player } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"
import { LoadingView } from "../../components/loading_view"
import { TrackRow } from "../../components/track_row"
import { ACCENT } from "../../theme/theme"

export function AlbumDetailView({
  albumId,
  title,
  cover,
  subtitle,
  session,
}: {
  albumId: string | number
  title: string
  cover?: string
  subtitle?: string
  session: Session | null
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [songs, setSongs] = useState<AlbumSongTrack[]>([])
  const [total, setTotal] = useState(0)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await albumService.loadSongs(session, albumId)
      setSongs(result.songs)
      setTotal(result.total)
      log.info("album", "专辑详情加载成功", title, result.songs.length, "首")
    } catch (e) {
      log.error("album", "专辑详情加载异常:", e)
      setError("加载失败，请稍后重试")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [albumId])

  return (
    <ScrollView navigationTitle={title} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {loading ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <LoadingView />
        </VStack>
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ErrorView message={error} onRetry={() => void load()} />
        </VStack>
      ) : (
        <VStack spacing={0} padding={{ top: 4, bottom: 110 }}>

          <HStack spacing={14} padding={{ horizontal: 16, vertical: 12 }}>
            <VStack frame={{ width: 96, height: 96 }}>
              {cover ? (
                <Image
                  imageUrl={cover}
                  resizable={true}
                  scaleToFill={true}
                  frame={{ width: 96, height: 96 }}
                  clipShape={{ type: "rect", cornerRadius: 12 }}
                  placeholder={
                    <VStack frame={{ width: 96, height: 96 }} alignment="center" background="secondarySystemFill" clipShape={{ type: "rect", cornerRadius: 12 }}>
                      <Image systemName="music.note" font={28} foregroundStyle="secondaryLabel" />
                    </VStack>
                  }
                />
              ) : (
                <VStack frame={{ width: 96, height: 96 }} alignment="center" background="secondarySystemFill" clipShape={{ type: "rect", cornerRadius: 12 }}>
                  <Image systemName="music.note" font={28} foregroundStyle="secondaryLabel" />
                </VStack>
              )}
            </VStack>
            <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="title2" fontWeight="bold" lineLimit={2}>{title}</Text>
              {subtitle ? (
                <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>{subtitle}</Text>
              ) : null}
              <Text font="caption" foregroundStyle="tertiaryLabel">
                共 {total > 0 ? total : songs.length} 首
              </Text>
              {songs.length > 0 ? (
                <Button buttonStyle="plain" action={() => void player.playTracks(songs, 0)}>
                  <HStack spacing={4}>
                    <Image systemName="play.fill" font={12} foregroundStyle={ACCENT} />
                    <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>播放全部</Text>
                  </HStack>
                </Button>
              ) : null}
            </VStack>
            <Spacer />
          </HStack>

          {songs.length > 0 ? (
            <VStack spacing={0}>
              {songs.map((song) => (
                <TrackRow key={song.id} track={song} />
              ))}
            </VStack>
          ) : (
            <VStack padding={32} alignment="center" spacing={12}>
              <Image systemName="music.note" font={40} foregroundStyle="secondaryLabel" />
              <Text foregroundStyle="secondaryLabel">该专辑暂无歌曲</Text>
            </VStack>
          )}
        </VStack>
      )}
    </ScrollView>
  )
}
