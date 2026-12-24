import {
  EnvironmentValuesReader,
  ScrollView,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { VirtualNode } from "scripting"
import {
  FollowedItem,
  PlaylistItem,
  fetchCollectedPlaylists,
  fetchFollowedList,
  fetchMyPlaylists,
  fetchPlaylistSongs,
  subscribeFollowChanged,
} from "../core/api"
import { CookieJar } from "../core/cookie"
import { ensureLikedLoaded, peekLiked, rememberLikedPlaylist, subscribeLiked } from "../core/liked"
import { createLogger } from "../core/logger"
import { musicPlayer } from "../core/player-manager"
import { subscribePlaylistFavChanged } from "../core/playlist-fav"
import { setImageLoadsPaused } from "../core/image"
import { useIsHomeMode } from "./ViewActivity"
import {
  PLAYLIST_SORT_OPTIONS,
  PlaylistScopeFilter,
  PlaylistSortOrder,
  PlaylistViewMode,
  filterAndSortPlaylists,
  partitionLibraryPlaylists,
} from "./library/library-helpers"
import { LibraryErrorBanner, LibrarySkeletonView, type LibrarySyncIssue } from "./library/LibraryPrimitives"
import { isLoginExpiredError } from "./request-feedback"
import { LibraryStatsHeader } from "./library/LibraryStatsHeader"
import { LikedVinylHeroCard } from "./library/LikedVinylHeroCard"
import { FollowedArtistsShelf } from "./library/FollowedArtistsShelf"
import { PlaylistHubSection } from "./library/PlaylistHubSection"

const log = createLogger("library")

export function LibraryView({ uin, trailingAction }: {
  uin: string
  trailingAction?: VirtualNode
}) {
  const inHome = useIsHomeMode()
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([])
  const [followed, setFollowed] = useState<FollowedItem[]>([])
  const [likedSnapshot, setLikedSnapshot] = useState(() => peekLiked())
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncIssue, setSyncIssue] = useState<LibrarySyncIssue | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [heroPlayBusy, setHeroPlayBusy] = useState(false)

  const [scope, setScope] = useState<PlaylistScopeFilter>("all")
  const [viewMode, setViewMode] = useState<PlaylistViewMode>("grid")
  const [sortOrder, setSortOrder] = useState<PlaylistSortOrder>("default")
  const [playlistQuery, setPlaylistQuery] = useState("")

  const silentRef = useRef(false)
  const partitionsRef = useRef<{ uin: string; mine: PlaylistItem[]; collected: PlaylistItem[] }>({
    uin,
    mine: [],
    collected: [],
  })
  const generationRef = useRef(0)
  const uinRef = useRef(uin)
  uinRef.current = uin
  const heroBusyRef = useRef(false)

  const refresh = useCallback((silent = true) => {
    silentRef.current = silent
    generationRef.current += 1
    setReloadToken(v => v + 1)
  }, [])

  useEffect(() => {
    return () => setImageLoadsPaused(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    const generation = ++generationRef.current
    const jar = CookieJar.load()
    const isCurrent = () =>
      !cancelled && generationRef.current === generation && uinRef.current === uin && jar.isCurrentSession()
    const silent = silentRef.current
    silentRef.current = false

    if (partitionsRef.current.uin !== uin) {
      partitionsRef.current = { uin, mine: [], collected: [] }
      setPlaylists([])
      setFollowed([])
      setLoading(true)
      setSyncing(false)
    } else if (!silent) {
      setLoading(true)
      setSyncing(false)
    } else {
      setSyncing(true)
    }
    if (!silent) setSyncIssue(null)

    const run = async () => {
      try {
        const [mine, collected, follow] = await Promise.allSettled([
          fetchMyPlaylists(jar).then(items => {
            if (isCurrent()) rememberLikedPlaylist(jar, items)
            return items
          }),
          fetchCollectedPlaylists(jar),
          fetchFollowedList(0, 24, jar),
        ])
        if (!isCurrent()) return
        const previous = partitionsRef.current
        if (mine.status === "fulfilled") previous.mine = mine.value
        if (collected.status === "fulfilled") previous.collected = collected.value
        if (follow.status === "fulfilled") setFollowed(follow.value.items)

        const map = new Map<string, PlaylistItem>()
        for (const item of [...previous.mine, ...previous.collected]) {
          if (!item.dissid || map.has(item.dissid)) continue
          map.set(item.dissid, item)
        }
        setPlaylists([...map.values()])
        const results = [mine, collected, follow]
        if (results.some(result => result.status === "rejected" && isLoginExpiredError(result.reason))) {
          setSyncIssue("loginExpired")
        } else {
          setSyncIssue(results.some(result => result.status === "rejected") ? "retryable" : null)
        }
      } catch (error) {
        log.event("warn", "library.sync_failed", { error })
        if (isCurrent()) setSyncIssue(isLoginExpiredError(error) ? "loginExpired" : "retryable")
      } finally {
        if (isCurrent()) {
          setLoading(false)
          setSyncing(false)
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [uin, reloadToken])

  useEffect(() => {
    const syncLiked = () => setLikedSnapshot(peekLiked())
    syncLiked()
    void ensureLikedLoaded()
    const offLiked = subscribeLiked(syncLiked)
    const offPlaylist = subscribePlaylistFavChanged(() => refresh(true))
    const offFollow = subscribeFollowChanged(() => refresh(true))
    return () => {
      offLiked()
      offPlaylist()
      offFollow()
    }
  }, [refresh])

  const partition = useMemo(
    () => partitionLibraryPlaylists(playlists, likedSnapshot?.dissid),
    [playlists, likedSnapshot?.dissid],
  )

  const filteredPlaylists = useMemo(
    () =>
      filterAndSortPlaylists(partition.otherPlaylists, {
        scope,
        query: playlistQuery,
        sort: sortOrder,
      }),
    [partition.otherPlaylists, scope, playlistQuery, sortOrder],
  )

  const likedDisplayCount = useMemo(() => {
    const fromPlaylist = partition.likedPlaylist?.songCount ?? 0
    const fromSnapshot = likedSnapshot?.songCount ?? 0
    return Math.max(fromPlaylist, fromSnapshot)
  }, [partition.likedPlaylist?.songCount, likedSnapshot?.songCount])

  const handlePlayLiked = useCallback(async (shuffle: boolean) => {
    const target = partition.likedPlaylist
    if (!target || heroBusyRef.current) return
    heroBusyRef.current = true
    setHeroPlayBusy(true)
    void Haptics.transient(0.55, 0.5).catch(() => {})
    const jar = CookieJar.load()
    try {
      const detail = await fetchPlaylistSongs(target.dissid, jar, 0, 200)
      if (!detail.songs.length) {
        await Dialog.alert({ title: "我喜欢的音乐", message: "红心曲库暂时还没有可播放的歌曲。" })
        return
      }
      if (shuffle) {
        musicPlayer.setMode("shuffle")
        await musicPlayer.playQueue(detail.songs, 0, { skipDisliked: true, randomStart: true })
      } else {
        await musicPlayer.playQueue(detail.songs, 0, { skipDisliked: true })
      }
    } catch (error) {
      log.event("warn", "library.play_liked_failed", { error })
      if (uinRef.current !== uin || !jar.isCurrentSession()) return
      if (isLoginExpiredError(error)) {
        setSyncIssue("loginExpired")
        return
      }
      await Dialog.alert({ title: "起播失败", message: "暂时无法播放，请稍后重试。" })
        .catch(alertError => log.event("warn", "library.play_liked_feedback_failed", { error: alertError }))
    } finally {
      heroBusyRef.current = false
      setHeroPlayBusy(false)
    }
  }, [partition.likedPlaylist, uin])

  const handleSelectScope = useCallback((nextScope: PlaylistScopeFilter) => {
    if (nextScope === scope) return
    void Haptics.transient(0.25, 0.3).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.22 }), () => {
      setScope(nextScope)
    })
  }, [scope])

  const handleToggleViewMode = useCallback(() => {
    void Haptics.transient(0.3, 0.35).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.24 }), () => {
      setViewMode(prev => (prev === "grid" ? "list" : "grid"))
    })
  }, [])

  const handleCycleSortOrder = useCallback(() => {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.22 }), () => {
      setSortOrder(prev => {
        const idx = PLAYLIST_SORT_OPTIONS.findIndex(opt => opt.key === prev)
        const nextIdx = (idx + 1) % PLAYLIST_SORT_OPTIONS.length
        return PLAYLIST_SORT_OPTIONS[nextIdx]?.key ?? "default"
      })
    })
  }, [])

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        return (
          <ScrollView
            axes="vertical"
            scrollDismissesKeyboard="interactively"
            modifiers={modifiers()
              .background("systemBackground")
              .onScrollPhaseChange((_oldPhase, newPhase) => {
                setImageLoadsPaused(newPhase !== "idle")
              })}
          >
            <VStack
              alignment="center"
              spacing={inHome ? 20 : 22}
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", alignment: "center" })
                .padding({ horizontal: 16, top: 8, bottom: inHome ? 156 : 36 })}
            >
              <LibraryStatsHeader
                totalSongs={partition.totalSongs}
                refreshing={syncing || loading}
                onRefresh={() => {
                  void Haptics.transient(0.35, 0.35).catch(() => {})
                  refresh(true)
                }}
                trailingAction={trailingAction}
              />

              {syncIssue ? (
                <LibraryErrorBanner
                  issue={syncIssue}
                  isDark={isDark}
                  onRetry={() => refresh(true)}
                />
              ) : null}

              {loading && playlists.length === 0 ? (
                <LibrarySkeletonView />
              ) : (
                <VStack
                  alignment="center"
                  spacing={22}
                  modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}
                >
                  <LikedVinylHeroCard
                    likedPlaylist={partition.likedPlaylist}
                    likedCount={likedDisplayCount}
                    isDark={isDark}
                    actionBusy={heroPlayBusy}
                    onPlayAll={() => {
                      void handlePlayLiked(false)
                    }}
                    onShufflePlay={() => {
                      void handlePlayLiked(true)
                    }}
                  />

                  <FollowedArtistsShelf items={followed} isDark={isDark} />

                  <PlaylistHubSection
                    allPlaylists={partition.otherPlaylists}
                    visiblePlaylists={filteredPlaylists}
                    scope={scope}
                    viewMode={viewMode}
                    sortOrder={sortOrder}
                    query={playlistQuery}
                    isDark={isDark}
                    onSelectScope={handleSelectScope}
                    onToggleViewMode={handleToggleViewMode}
                    onCycleSortOrder={handleCycleSortOrder}
                    onChangeQuery={setPlaylistQuery}
                  />
                </VStack>
              )}
            </VStack>
          </ScrollView>
        )
      }}
    </EnvironmentValuesReader>
  )
}
