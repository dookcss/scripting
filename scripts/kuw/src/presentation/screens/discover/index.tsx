import {
  Button,
  HStack,
  Image,
  Menu,
  NavigationDestination,
  Script,
  ScrollView,
  Spacer,
  TabView,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { Track, trackIdFromHash } from "../../../domain/music/models"
import {
  HomeFeed,
  HomeFeedBanner,
  HomeFeedCard,
  SpecialCard,
  loadHomeFeed,
  loadCardTracks,
  loadSpecialPlaylists,
} from "../../../features/discovery/discovery_service"
import { player } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"
import { LoadingView } from "../../components/loading_view"
import { screenNavigation } from "../../components/screen_navigation"
import { ACCENT } from "../../theme/theme"
import { CardDetailView } from "./card_detail"
import { RankView } from "../rank"
import { LibraryView } from "../library"
import { SearchView } from "../search"
import { SettingView, SettingViewProps } from "../settings"

function SpecialRail({
  cards,
  onPlaySong,
}: {
  cards: SpecialCard[]
  onPlaySong: (song: { hash: string; albumAudioId: string }) => void
}) {
  if (cards.length === 0) return null
  return (
    <VStack spacing={10}>
      <HStack padding={{ horizontal: 16 }} frame={{ maxWidth: "infinity" }}>
        <Image systemName="sparkles" font={15} foregroundStyle={ACCENT} />
        <Text font="headline" fontWeight="bold">为你推荐</Text>
      </HStack>
      <ScrollView axes="horizontal" padding={{ horizontal: 16 }}>
        <HStack spacing={12} alignment="top">
          {cards.map((it) => (
            <VStack
              key={it.id}
              spacing={5}
              frame={{ width: 130 }}
              onTapGesture={() => {
                if (it.kind === "song" && it.song) {
                  onPlaySong({ hash: it.song.musichash, albumAudioId: it.song.albumAudioId })
                }
              }}
            >
              {it.cover ? (
                <Image
                  imageUrl={it.cover}
                  resizable={true}
                  scaleToFill={true}
                  frame={{ width: 130, height: 130 }}
                  clipShape={{ type: "rect", cornerRadius: 12 }}
                  placeholder={
                    <VStack frame={{ width: 130, height: 130 }} alignment="center" background="secondarySystemFill" clipShape={{ type: "rect", cornerRadius: 12 }}>
                      <Image systemName={it.kind === "song" ? "music.note" : "sparkles"} font={32} foregroundStyle="secondaryLabel" />
                    </VStack>
                  }
                />
              ) : null}
              <Text lineLimit={2} font="subheadline" fontWeight="medium">
                {it.title}
              </Text>
              <HStack spacing={3}>
                <Image systemName={it.kind === "song" ? "play.circle.fill" : "safari.fill"} font={10} foregroundStyle="tertiaryLabel" />
                <Text font="caption" foregroundStyle="tertiaryLabel">
                  {it.kind === "song" ? "可播放" : "运营活动"}
                </Text>
              </HStack>
            </VStack>
          ))}
        </HStack>
      </ScrollView>
    </VStack>
  )
}

function trackFromBanner(song: { hash: string; albumAudioId: string }): Track {
  return {
    id: trackIdFromHash(song.hash),
    hash: song.hash,
    albumAudioId: song.albumAudioId,
    title: "轮播推荐",
    artist: "",
    album: "",
    duration: 0,
    isDownloaded: false,
    addedAt: Date.now(),
    playCount: 0,
    isFavorite: false,
    provider: "kugou",
  }
}

function BannerCarousel({
  banners,
  onPlaySong,
}: {
  banners: HomeFeedBanner[]
  onPlaySong: (song: { hash: string; albumAudioId: string }) => void
}) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const count = banners.length

  if (count === 0) return null

  return (
    <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
      <TabView
        tabIndex={currentIndex}
        onTabIndexChanged={(idx) => setCurrentIndex(idx)}
        tabViewStyle="pageNeverDisplayIndex"
        frame={{ maxWidth: "infinity", minHeight: 150 }}
      >
        {banners.map((b, i) => (
          <VStack
            key={b.id}
            tag={i}
            padding={{ horizontal: 16 }}
            frame={{ maxWidth: "infinity", minHeight: 150 }}
            onTapGesture={() => {
              if (b.kind === "song" && b.song) onPlaySong(b.song)
            }}
          >
            {b.imageUrl ? (
              <Image
                imageUrl={b.imageUrl}
                resizable={true}
                scaleToFill={true}
                frame={{ maxWidth: "infinity", minHeight: 150 }}
                clipShape={{ type: "rect", cornerRadius: 16 }}
                placeholder={
                  <VStack
                    frame={{ maxWidth: "infinity", minHeight: 150 }}
                    alignment="center"
                    background="secondarySystemFill"
                    clipShape={{ type: "rect", cornerRadius: 16 }}
                  >
                    <Image systemName="photo" font={32} foregroundStyle="secondaryLabel" />
                  </VStack>
                }
              />
            ) : null}
          </VStack>
        ))}
      </TabView>

      {count > 1 ? (
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
          {banners.map((_, i) => (
            <VStack
              key={i}
              frame={{ width: i === currentIndex ? 16 : 5, height: 5 }}
              background={i === currentIndex ? ACCENT : "secondarySystemFill"}
              clipShape={{ type: "capsule", style: "circular" }}
            />
          ))}
        </HStack>
      ) : null}
    </VStack>
  )
}

function cardIcon(cardId: string): string {
  switch (Number(cardId)) {
    case 3032:
      return "quote.bubble.fill"
    case 3101:
      return "flame.fill"
    case 3001:
      return "sun.max.fill"
    default:
      return "music.note"
  }
}

function TrackCardSection({
  card,
  session,
  path,
}: {
  card: HomeFeedCard
  session: Session | null
  path: Observable<string[]>
}) {

  const [tracks, setTracks] = useState<Track[]>(card.tracks)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)

  const handlePlayAll = async () => {
    if (tracks.length >= 30) {
      void player.playTracks(tracks, 0)
      return
    }
    if (tracks.length > 0) {
      void player.playTracks(tracks, 0)
    }
    try {
      const fullList = await loadCardTracks(session, card.cardId, 30, 1)
      if (fullList && fullList.length > 0) {
        setTracks(fullList)
        setHasMore(false)
        player.setQueue(fullList)
        if (tracks.length === 0) {
          void player.playTracks(fullList, 0)
        }
      }
    } catch (e) {
      log.error("discover", "播放全部拉取完整歌曲失败:", e)
    }
  }

  const handlePlayTrack = async (index: number) => {
    void player.playTracks(tracks, index)
    if (tracks.length < 30) {
      try {
        const fullList = await loadCardTracks(session, card.cardId, 30, 1)
        if (fullList && fullList.length > 0) {
          setTracks(fullList)
          setHasMore(false)
          player.setQueue(fullList)
        }
      } catch (e) {
        log.error("discover", "单曲播放后台扩充列表失败:", e)
      }
    }
  }

  const loadMore = async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    try {
      const fullList = await loadCardTracks(session, card.cardId, 30, 1)
      if (fullList && fullList.length > 0) {
        setTracks(fullList)
        setHasMore(false)
      } else {
        setHasMore(false)
      }
    } catch (e) {
      log.error("discover", "卡片加载更多异常:", e)
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <VStack padding={{ horizontal: 16 }}>
      <VStack
        alignment="leading"
        spacing={12}
        padding={{ vertical: 14 }}
        background="secondarySystemBackground"
        clipShape={{ type: "rect", cornerRadius: 18 }}
        shadow={{ color: "rgba(0,0,0,0.06)", radius: 10, x: 0, y: 4 }}
      >

        <HStack padding={{ horizontal: 14 }} spacing={10}>
          <HStack
            spacing={10}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            contentShape="rect"
            onTapGesture={() => {
              path.setValue([...path.value, `card:${card.cardId}:${encodeURIComponent(card.title)}`])
            }}
          >
            <Image systemName={cardIcon(card.cardId)} font={16} foregroundStyle={ACCENT} />
            <VStack
              alignment="leading"
              spacing={2}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              <Text lineLimit={1} font="headline" fontWeight="bold">
                {card.title}
              </Text>
              {card.subtitle ? (
                <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel">
                  {card.subtitle}
                </Text>
              ) : null}
            </VStack>
          </HStack>
          <Button
            buttonStyle="plain"
            action={() => {
              void handlePlayAll()
            }}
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

        {tracks.length > 0 ? (
          <ScrollView axes="horizontal" padding={{ horizontal: 14, top: 2 }}>
            <HStack spacing={14} alignment="top">
              {tracks.map((track, index) => (
                <VStack
                  key={`${card.cardId}-${track.id}`}
                  spacing={5}
                  frame={{ width: 112 }}
                  onTapGesture={() => {
                    void handlePlayTrack(index)
                  }}
                >
                  {track.coverUrl ? (
                    <Image
                      imageUrl={track.coverUrl}
                      resizable={true}
                      scaleToFill={true}
                      frame={{ width: 112, height: 112 }}
                      clipShape={{ type: "rect", cornerRadius: 12 }}
                      shadow={{ color: "rgba(0,0,0,0.10)", radius: 6, x: 0, y: 2 }}
                      placeholder={
                        <VStack
                          frame={{ width: 112, height: 112 }}
                          alignment="center"
                          background="secondarySystemFill"
                          clipShape={{ type: "rect", cornerRadius: 12 }}
                        >
                          <Image systemName="music.note" font={30} foregroundStyle="secondaryLabel" />
                        </VStack>
                      }
                    />
                  ) : (
                    <VStack
                      frame={{ width: 112, height: 112 }}
                      alignment="center"
                      background="secondarySystemFill"
                      clipShape={{ type: "rect", cornerRadius: 12 }}
                    >
                      <Image systemName="music.note" font={30} foregroundStyle="secondaryLabel" />
                    </VStack>
                  )}
                  <Text lineLimit={1} font="subheadline" fontWeight="medium">
                    {track.title}
                  </Text>
                  <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel">
                    {track.artist}
                  </Text>
                </VStack>
              ))}

              {hasMore ? (
                <VStack
                  frame={{ width: 112, height: 148 }}
                  alignment="center"
                  spacing={6}
                  onTapGesture={() => {
                    void loadMore()
                  }}
                >
                  <VStack
                    frame={{ width: 112, height: 112 }}
                    alignment="center"
                    background="rgba(102, 196, 235, 0.10)"
                    clipShape={{ type: "rect", cornerRadius: 12 }}
                  >
                    <Image
                      systemName={loadingMore ? "hourglass" : "arrow.right.circle"}
                      font={30}
                      foregroundStyle={loadingMore ? ACCENT : "secondaryLabel"}
                    />
                  </VStack>
                  <Text font="caption" foregroundStyle="secondaryLabel">
                    {loadingMore ? "加载中…" : "点击加载更多"}
                  </Text>
                </VStack>
              ) : null}
            </HStack>
          </ScrollView>
        ) : null}
      </VStack>
    </VStack>
  )
}

export function DiscoverView({
  onExit,
  session,
  sessionReady,
  path,
  settingProps,
}: {
  onExit?: () => void

  session: Session | null

  sessionReady: boolean

  path: Observable<string[]>

  settingProps?: SettingViewProps
}) {
  const navProps = screenNavigation("推荐", onExit)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feed, setFeed] = useState<HomeFeed | null>(null)
  const [specials, setSpecials] = useState<SpecialCard[]>([])

  const load = async (asRefresh = false) => {

    if (asRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setError(null)
    }
    try {
      log.info("discover", asRefresh ? "静默刷新卡片流" : "加载官方卡片流", "userid=", session?.userid ?? "0")
      const [result, cards] = await Promise.all([
        loadHomeFeed(session),
        loadSpecialPlaylists(session, 1),
      ])
      setFeed(result)
      setSpecials(cards ?? [])
      log.info("discover", asRefresh ? "刷新完成" : "卡片流加载成功", "banners=", result?.banners?.length ?? 0, "cards=", result?.cards?.length ?? 0, "推荐位=", cards?.length ?? 0)
    } catch (e) {
      log.error("discover", "卡片流加载异常:", e)
      if (!asRefresh) setError("获取推荐失败，请稍后重试")
    } finally {
      if (asRefresh) setRefreshing(false)
      else setLoading(false)
    }
  }

  useEffect(() => {

    if (!sessionReady) return

    void load(feed != null)
  }, [sessionReady, session?.token])

  if (loading) {
    return (
      <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} {...navProps}>
        <LoadingView />
      </VStack>
    )
  }

  if (error) {
    return (
      <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} {...navProps}>
        <ErrorView message={error} onRetry={() => void load()} />
      </VStack>
    )
  }

  const hasContent = (feed?.cards.length ?? 0) > 0 || (feed?.banners.length ?? 0) > 0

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

  const moreMenu = (
    <Menu
      title="更多"
      systemImage="ellipsis.circle"
    >
      <Button
        title="换一批推荐"
        systemImage="arrow.clockwise"
        action={() => void load(true)}
      />
      <Button
        title="资料库"
        systemImage="music.note.list"
        action={() => {
          path.setValue([...path.value, "library"])
        }}
      />
      <Button
        title="搜索"
        systemImage="magnifyingglass"
        action={() => {
          path.setValue([...path.value, "search"])
        }}
      />
      {settingProps ? (
        <Button
          title="设置"
          systemImage="gear"
          action={() => {
            path.setValue([...path.value, "settings"])
          }}
        />
      ) : null}
    </Menu>
  )

  const viewProps = {
    ...navProps,
    toolbar: {
      ...(navProps.toolbar as Record<string, any> | undefined),
      topBarTrailing:
        Script.env === "home_screen"
          ? [refreshButton, moreMenu]
          : [refreshButton],
    },
    navigationDestination: (
      <NavigationDestination>
        {(route) => {
          if (route === "rank") {
            return <RankView session={session} />
          }
          if (route.startsWith("card:")) {
            const parts = route.split(":")
            const cardId = parts[1]
            const title = decodeURIComponent(parts.slice(2).join(":"))
            return <CardDetailView cardId={cardId} title={title} session={session} />
          }
          if (route === "library") {
            return <LibraryView onExit={onExit} />
          }
          if (route === "search") {
            return <SearchView onExit={onExit} session={session} />
          }
          if (route === "settings" && settingProps) {
            return <SettingView {...settingProps} onExit={onExit} />
          }
          return <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
        }}
      </NavigationDestination>
    ),
  }

  return (
    <ScrollView {...viewProps} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={22} padding={{ bottom: 20 }}>

        {feed ? (
          <BannerCarousel
            banners={feed.banners}
            onPlaySong={(song) => {
              void player.play(trackFromBanner(song))
            }}
          />
        ) : null}

        {feed ? (
          <HStack padding={{ horizontal: 16 }}>
            <VStack
              frame={{ maxWidth: "infinity" }}
              padding={{ horizontal: 14, vertical: 12 }}
              background="secondarySystemBackground"
              clipShape={{ type: "rect", cornerRadius: 14 }}
              contentShape="rect"
              onTapGesture={() => {
                path.setValue([...path.value, "rank"])
              }}
            >
              <HStack spacing={10} frame={{ maxWidth: "infinity" }} alignment="center">
                <VStack
                  frame={{ width: 34, height: 34 }}
                  background="rgba(255,90,90,0.12)"
                  clipShape={{ type: "rect", cornerRadius: 9 }}
                  alignment="center"
                >
                  <Image systemName="flame.fill" font={16} foregroundStyle="#ff5a5a" />
                </VStack>
                <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                  <Text font="body" fontWeight="semibold">热歌榜</Text>
                  <Text font="caption" foregroundStyle="secondaryLabel">每日更新 · 全网热门单曲</Text>
                </VStack>
              </HStack>
            </VStack>
          </HStack>
        ) : null}

        {specials.length > 0 ? (
          <SpecialRail
            cards={specials}
            onPlaySong={(song) => {
              void player.play(trackFromBanner(song))
            }}
          />
        ) : null}

        {feed?.cards.map((card, index) => (
          <TrackCardSection key={`${card.cardId}-${index}`} card={card} session={session} path={path} />
        ))}

        {!hasContent ? (
          <VStack padding={32} alignment="center" spacing={12}>
            <Image systemName="sparkles" font={40} foregroundStyle="secondaryLabel" />
            <Text foregroundStyle="secondaryLabel">暂无推荐，点击下方按钮重试</Text>
            <Button title="加载推荐" tint={ACCENT} action={() => void load()} />
          </VStack>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
