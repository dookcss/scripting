import { Button, HStack, Image, ScrollView, Spacer, Text, VStack, useEffect, useState } from "scripting"
import type { Color } from "scripting"
import { log } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { Track } from "../../../domain/music/models"
import { loadRankTracks } from "../../../features/discovery/discovery_service"
import { player } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"
import { TrackListSkeleton } from "../../components/skeleton"
import { TrackRow } from "../../components/track_row"
import { ACCENT } from "../../theme/theme"

export const RANK_CONFIG = { id: 38236, title: "热歌榜" } as const

function rankBadge(index: number): { text: string; color: Color } {
  if (index === 0) return { text: "1", color: "#ff5a5a" }
  if (index === 1) return { text: "2", color: "#ff9d45" }
  if (index === 2) return { text: "3", color: "#ffc94d" }
  return { text: String(index + 1), color: "tertiaryLabel" }
}

export function RankView({
  rankId = RANK_CONFIG.id,
  title = RANK_CONFIG.title,
  session,
}: {
  rankId?: number
  title?: string
  session: Session | null
}) {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [total, setTotal] = useState(0)

  const load = async (asRefresh = false) => {
    if (asRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setError(null)
    }
    try {
      const result = await loadRankTracks(session, rankId, 1, 100)
      setTracks(result?.tracks ?? [])
      setTotal(result?.total ?? 0)
      log.info("rank", asRefresh ? "榜单刷新完成" : "榜单加载成功", title, result?.tracks?.length, "首")
    } catch (e) {
      log.error("rank", "榜单加载异常:", e)
      if (!asRefresh) setError("榜单加载失败，请稍后重试")
    } finally {
      if (asRefresh) setRefreshing(false)
      else setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [rankId])

  const refreshButton = (
    <Button buttonStyle="plain" action={() => void load(true)}>
      <HStack spacing={4}>
        <Image systemName="arrow.clockwise" font={14} foregroundStyle={ACCENT} />
        <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>
          {refreshing ? "刷新中" : "刷新"}
        </Text>
      </HStack>
    </Button>
  )

  return (
    <ScrollView navigationTitle={title} toolbar={{ topBarTrailing: [refreshButton] }} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {loading ? (
        <TrackListSkeleton title={`${title} · 热门歌曲`} hasRankBadge={true} />
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ErrorView message={error} onRetry={() => void load()} />
        </VStack>
      ) : (
        <VStack spacing={0} padding={{ top: 4, bottom: 110 }}>
          {tracks.length > 0 ? (
            <HStack
              padding={{ horizontal: 16, vertical: 8 }}
              frame={{ maxWidth: "infinity" }}
            >
              <Image systemName="flame.fill" font={14} foregroundStyle="#ff5a5a" />
              <Text font="subheadline" foregroundStyle="secondaryLabel">
                {title} · 共 {total} 首
              </Text>
              <Spacer />
              <Button buttonStyle="plain" action={() => void player.playTracks(tracks, 0)}>
                <HStack spacing={4}>
                  <Image systemName="play.fill" font={12} foregroundStyle={ACCENT} />
                  <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>全部播放</Text>
                </HStack>
              </Button>
            </HStack>
          ) : null}
          <VStack spacing={0}>
            {tracks.map((track, index) => (
              <HStack key={`rank-${track.id}-${index}`} spacing={0}>
                <VStack
                  frame={{ width: 34 }}
                  alignment="center"
                  padding={{ horizontal: 8 }}
                >
                  <Text
                    font={index < 3 ? "title3" : "body"}
                    fontWeight={index < 3 ? "bold" : "regular"}
                    foregroundStyle={rankBadge(index).color}
                  >
                    {rankBadge(index).text}
                  </Text>
                </VStack>
                <VStack frame={{ maxWidth: "infinity" }}>
                  <TrackRow track={track} showCover={true} />
                </VStack>
              </HStack>
            ))}
          </VStack>
        </VStack>
      )}
    </ScrollView>
  )
}
