import {
  Button,
  Circle,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ProgressView,
  RoundedRectangle,
  ScrollView,
  Text,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { fetchPlaylistSongs, isRepeatedPlaylistPage, type SongItem } from "../core/api"
import { CookieJar } from "../core/cookie"
import { beginLikedPlaylistRead } from "../core/liked"
import { musicPlayer } from "../core/player-manager"
import { CoverBox } from "./CoverBox"
import { getRequestFailureMessage, LOGIN_EXPIRED_PROMPT } from "./request-feedback"
import { useRemoteImage } from "./useRemoteImage"
import {
  ACCENT,
  EmptyState,
  PlayableSongRow,
  PlaylistFavButton,
  SkeletonList,
  alertLikeError,
  mergeUniqueById,
  useLoadMoreOnBottom,
  usePlaybackMarker,
} from "./ui"

const PAGE_SIZE = 100

export function PlaylistView({
  dissid,
  title,
  coverUrl,
}: {
  dissid: string
  title: string
  coverUrl?: string
}) {
  const dismiss = Navigation.useDismiss()
  const [songs, setSongs] = useState<SongItem[]>([])
  const [playlistName, setPlaylistName] = useState(title)
  const [playlistCover, setPlaylistCover] = useState(coverUrl ?? "")
  const [totalCount, setTotalCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const cover = useRemoteImage(playlistCover)

  const playback = usePlaybackMarker()

  const loadingMoreRef = useRef(false)

  const fetchedRef = useRef(0)

  const generationRef = useRef(0)
  const dissidRef = useRef(dissid)
  const sessionTokenRef = useRef<string | null>(null)
  const previousPageRef = useRef<readonly SongItem[]>([])
  dissidRef.current = dissid

  useEffect(() => {
    let cancelled = false
    const gen = ++generationRef.current
    const isCurrent = () => !cancelled && generationRef.current === gen && dissidRef.current === dissid

    setSongs([])
    setPlaylistName(title)
    setPlaylistCover(coverUrl ?? "")
    setTotalCount(null)
    setHasMore(false)
    setLoading(true)
    setError(null)
    setLoadMoreError(null)
    setLoadingMore(false)
    fetchedRef.current = 0
    loadingMoreRef.current = false

    const jar = CookieJar.load()
    sessionTokenRef.current = jar.sessionToken
    previousPageRef.current = []
    const confirmLikedSongs = beginLikedPlaylistRead(dissid, jar)
    fetchPlaylistSongs(dissid, jar, 0, PAGE_SIZE)
      .then(result => {
        if (!isCurrent()) return
        if (!jar.isCurrentSession()) {
          setError("登录状态已变化，请重新打开歌单")
          return
        }
        confirmLikedSongs?.(result.songs)
        setSongs(mergeUniqueById([], result.songs, song => song.mid))
        setPlaylistName(result.name || title)
        if (result.coverUrl) setPlaylistCover(result.coverUrl)
        previousPageRef.current = result.songs
        fetchedRef.current = result.songs.length
        const total = result.reportedSongCount
        setTotalCount(total === null ? null : Math.max(total, fetchedRef.current))
        setHasMore(fetchedRef.current > 0 && (total === null || fetchedRef.current < total))
      })
      .catch(err => {
        if (!isCurrent()) return
        setError(getRequestFailureMessage(err, "歌单暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (isCurrent()) setLoading(false)
      })

    return () => {
      cancelled = true
      if (generationRef.current === gen) {
        generationRef.current += 1
        sessionTokenRef.current = null
      }
    }
  }, [dissid, reloadToken])

  function loadMore() {
    if (loadingMoreRef.current || !hasMore || loading || dissidRef.current !== dissid) return
    const jar = CookieJar.load()
    if (sessionTokenRef.current !== jar.sessionToken || !jar.isCurrentSession()) {
      setError("登录状态已变化，请重新打开歌单")
      return
    }
    const gen = generationRef.current
    loadingMoreRef.current = true
    setLoadingMore(true)
    setLoadMoreError(null)

    const offset = fetchedRef.current
    const confirmLikedSongs = beginLikedPlaylistRead(dissid, jar)
    fetchPlaylistSongs(dissid, jar, offset, PAGE_SIZE)
      .then(result => {
        if (generationRef.current !== gen || dissidRef.current !== dissid) return
        if (!jar.isCurrentSession()) {
          setError("登录状态已变化，请重新打开歌单")
          return
        }
        if (!result.songs.length) {
          if (totalCount !== null && offset < totalCount) {
            setLoadMoreError("歌单分页提前结束，请重试")
            return
          }
          setTotalCount(totalCount ?? offset)
          setHasMore(false)
          return
        }
        if (isRepeatedPlaylistPage(previousPageRef.current, result.songs)) {
          setLoadMoreError("歌单分页重复，请重试")
          return
        }
        confirmLikedSongs?.(result.songs)
        previousPageRef.current = result.songs
        fetchedRef.current = offset + result.songs.length
        setSongs(prev => {

          if (generationRef.current !== gen || dissidRef.current !== dissid) return prev
          return mergeUniqueById(prev, result.songs, song => song.mid)
        })
        const reportedTotal = totalCount ?? result.reportedSongCount
        setTotalCount(reportedTotal === null ? null : Math.max(reportedTotal, fetchedRef.current))
        setHasMore(reportedTotal === null || fetchedRef.current < reportedTotal)
      })
      .catch(err => {
        if (generationRef.current !== gen || dissidRef.current !== dissid) return
        setLoadMoreError(getRequestFailureMessage(err, "更多曲目暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (generationRef.current !== gen || dissidRef.current !== dissid) return
        loadingMoreRef.current = false
        setLoadingMore(false)
      })
  }

  const scrollHandler = useLoadMoreOnBottom(hasMore && !loading && !loadingMore && !error && !loadMoreError, loadMore)
  const songsRef = useRef(songs)
  songsRef.current = songs
  const playAtIndex = useCallback((index: number) => {
    void musicPlayer.playQueue(songsRef.current, index)
  }, [])

  return (
    <ScrollView
      axes="vertical"
      modifiers={modifiers()
        .background("systemBackground")
        .onScrollGeometryChange(scrollHandler)}
    >
      <VStack
        alignment="leading"
        spacing={20}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .padding({ horizontal: 16, top: 16, bottom: 32 })}
      >

        <HStack spacing={14}>
          <CoverBox
            image={cover}
            size={92}
            cornerRadius={12}
            fallbackSymbol="music.note.list"
          />
          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="title2" bold foregroundStyle="label" lineLimit={2}>
              {playlistName}
            </Text>

            <Text font="caption" foregroundStyle="secondaryLabel">
              {loading ? "正在加载…" : `${totalCount || songs.length} 首歌曲`}
            </Text>
            <HStack spacing={14} modifiers={modifiers().padding({ top: 2 })}>
              <Button
                action={() => {
                  void musicPlayer.playQueue(songs, 0, { skipDisliked: true })
                }}
                modifiers={modifiers().buttonStyle("plain")}
              >
                <HStack spacing={5}>
                  <Image systemName="play.circle.fill" font="title3" foregroundStyle={ACCENT} />

                  <Text font="subheadline" foregroundStyle={ACCENT}>
                    {hasMore ? `播放已加载 ${songs.length} 首` : "播放全部"}
                  </Text>
                </HStack>
              </Button>

              <PlaylistFavButton dissid={dissid} onError={alertLikeError} />
            </HStack>
          </VStack>

          <Button
            action={() => dismiss()}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack
              modifiers={modifiers()
                .frame({ width: 30, height: 30 })
                .background(<Circle modifiers={modifiers().foregroundStyle("tertiarySystemBackground")} />)
                .contentShape("circle")}
            >
              <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
            </HStack>
          </Button>
        </HStack>

        {loading ? <SkeletonList count={6} /> : null}

        {!loading && error ? (
          <VStack
            alignment="leading"
            spacing={8}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", alignment: "leading" })
              .padding(14)
              .background(
                <RoundedRectangle
                  cornerRadius={14}
                  style="continuous"
                  modifiers={modifiers().foregroundStyle("secondarySystemBackground")}
                />,
              )}
          >
            <Text font="subheadline" foregroundStyle="label">
              歌单加载失败
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
              {error}
            </Text>
            {error !== LOGIN_EXPIRED_PROMPT ? <Button title="重试" action={() => setReloadToken(v => v + 1)} /> : null}
          </VStack>
        ) : null}

        {!loading && !error && songs.length === 0 ? (
          <EmptyState icon="music.note" title="这个歌单还没有歌曲" />
        ) : null}

        {!loading && !error && songs.length > 0 ? (

          <LazyVStack alignment="leading" spacing={4}>
            {songs.map((song, index) => (
              <PlayableSongRow
                key={`${song.mid}-${index}`}
                index={index}
                mid={song.mid}
                playState={playback?.mid === song.mid ? (playback.playing ? "playing" : "paused") : null}
                title={song.name}
                subtitle={`${song.singer}${song.album ? ` · ${song.album}` : ""}`}
                onPlayIndex={playAtIndex}
                likeSong={song}
                onLikeError={alertLikeError}
              />
            ))}
          </LazyVStack>
        ) : null}

        {!loading && !error && loadingMore ? (
          <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
            <ProgressView
              progressViewStyle="circular"
              modifiers={modifiers().controlSize("small")}
            />
            <Text font="caption" foregroundStyle="secondaryLabel">
              正在加载更多…
            </Text>
          </HStack>
        ) : null}

        {!loading && !error && !loadingMore && loadMoreError ? (
          <HStack
            spacing={8}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity" })
              .padding({ vertical: 8 })
              .contentShape("rect")
              .onTapGesture(() => {
                if (loadMoreError !== LOGIN_EXPIRED_PROMPT) loadMore()
              })}
          >
            <Text font="caption" foregroundStyle="secondaryLabel">
              {loadMoreError === LOGIN_EXPIRED_PROMPT ? loadMoreError : "加载更多失败，轻点重试"}
            </Text>
          </HStack>
        ) : null}

        {!loading && !error && !hasMore && songs.length > 0 ? (
          <Text
            font="caption"
            foregroundStyle="tertiaryLabel"
            multilineTextAlignment="center"
            modifiers={modifiers().frame({ maxWidth: "infinity" })}
          >
            共 {totalCount ?? songs.length} 首
          </Text>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
