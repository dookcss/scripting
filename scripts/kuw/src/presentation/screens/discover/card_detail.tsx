import { Button, HStack, Image, ScrollView, Spacer, Text, VStack, useEffect, useState } from "scripting"
import { log } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { Track } from "../../../domain/music/models"
import { loadCardTracks } from "../../../features/discovery/discovery_service"
import { player } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"
import { TrackListSkeleton } from "../../components/skeleton"
import { TrackRow } from "../../components/track_row"
import { ACCENT } from "../../theme/theme"

export function CardDetailView({
  cardId,
  title,
  session,
}: {
  cardId: string | number
  title: string
  session: Session | null
}) {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])

  const load = async (asRefresh = false) => {

    if (asRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setError(null)
    }
    try {
      const list = await loadCardTracks(session, cardId)
      setTracks(list)
      log.info("discover", asRefresh ? "卡片详情刷新完成" : "卡片详情加载成功", title, list.length, "首")
    } catch (e) {
      log.error("discover", "卡片详情加载异常:", e)
      if (!asRefresh) setError("获取歌曲列表失败，请稍后重试")
    } finally {
      if (asRefresh) setRefreshing(false)
      else setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const refreshButton = (
    <Button
      buttonStyle="plain"
      action={() => void load(true)}
    >
      <HStack spacing={4}>
        <Image systemName="arrow.clockwise" font={14} foregroundStyle={ACCENT} />
        <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>
          {refreshing ? "刷新中" : "换一批"}
        </Text>
      </HStack>
    </Button>
  )

  return (
    <ScrollView navigationTitle={title} toolbar={{ topBarTrailing: [refreshButton] }} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {loading ? (
        <TrackListSkeleton title={title} />
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ErrorView message={error} onRetry={() => void load()} />
        </VStack>
      ) : (
        <VStack spacing={12} padding={{ top: 4, bottom: 110 }}>

          {tracks.length > 0 ? (
            <HStack padding={{ horizontal: 16 }} spacing={10}>
              <Text font="headline" fontWeight="bold" lineLimit={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                {title}
              </Text>
              <Button
                buttonStyle="plain"
                action={() => void player.playTracks(tracks, 0)}
              >
                <HStack
                  spacing={3}
                  padding={{ vertical: 6, horizontal: 10 }}
                  background="rgba(102, 196, 235, 0.14)"
                  clipShape={{ type: "rect", cornerRadius: 13 }}
                >
                  <Image systemName="play.fill" font={10} foregroundStyle={ACCENT} />
                  <Text font="caption" fontWeight="semibold" foregroundStyle={ACCENT}>播放全部</Text>
                </HStack>
              </Button>
            </HStack>
          ) : null}
          <VStack spacing={0}>
            {tracks.map((track) => (
              <TrackRow key={`detail-${track.id}`} track={track} />
            ))}
          </VStack>
          {tracks.length > 0 ? (
            <Text font="caption" foregroundStyle="tertiaryLabel" padding={{ horizontal: 16 }}>
              共 {tracks.length} 首 · 点击右上角换一批
            </Text>
          ) : (
            <VStack padding={32} alignment="center" spacing={12}>
              <Image systemName="music.note" font={40} foregroundStyle="secondaryLabel" />
              <Text foregroundStyle="secondaryLabel">该卡片暂无歌曲</Text>
            </VStack>
          )}
        </VStack>
      )}
    </ScrollView>
  )
}
