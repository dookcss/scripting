import {
  Button,
  Circle,
  HStack,
  Image,
  LazyVStack,
  Navigation,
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
import { AlbumDetail, SongItem, fetchAlbumSongs } from "../core/api"
import { musicPlayer } from "../core/player-manager"
import { CoverBox } from "./CoverBox"
import { getRequestFailureMessage, LOGIN_EXPIRED_PROMPT } from "./request-feedback"
import { useRemoteImage } from "./useRemoteImage"
import { ACCENT, EmptyState, PlayableSongRow, SkeletonList, alertLikeError, usePlaybackMarker } from "./ui"

export function AlbumView({
  albumMid,
  title,
  coverUrl,
  singer,
}: {
  albumMid: string
  title: string
  coverUrl?: string
  singer?: string
}) {
  const dismiss = Navigation.useDismiss()
  const [songs, setSongs] = useState<SongItem[]>([])
  const [albumName, setAlbumName] = useState(title)
  const [albumCover, setAlbumCover] = useState(coverUrl ?? "")
  const [albumSinger, setAlbumSinger] = useState(singer ?? "")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const cover = useRemoteImage(albumCover)
  const playback = usePlaybackMarker()
  const songsRef = useRef(songs)
  songsRef.current = songs
  const playAtIndex = useCallback((index: number) => {
    void musicPlayer.playQueue(songsRef.current, index)
  }, [])

  useEffect(() => {
    let cancelled = false
    setSongs([])
    setLoading(true)
    setError(null)

    fetchAlbumSongs(albumMid)
      .then((result: AlbumDetail) => {
        if (cancelled) return
        setSongs(result.songs)
        if (result.name && result.name !== "专辑") setAlbumName(result.name)
        if (result.coverUrl) setAlbumCover(result.coverUrl)
        if (result.singer) setAlbumSinger(result.singer)
      })
      .catch(err => {
        if (cancelled) return
        setError(getRequestFailureMessage(err, "专辑暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [albumMid, reloadToken])

  return (
    <ScrollView
      axes="vertical"
      modifiers={modifiers().background("systemBackground")}
    >
      <VStack
        alignment="leading"
        spacing={20}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .padding({ horizontal: 16, top: 16, bottom: 32 })}
      >
        <HStack spacing={14}>
          <CoverBox image={cover} size={92} cornerRadius={12} fallbackSymbol="square.stack" />
          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="title2" bold foregroundStyle="label" lineLimit={2}>
              {albumName}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {albumSinger ? `${albumSinger} · ` : ""}
              {loading ? "正在加载…" : `${songs.length} 首歌曲`}
            </Text>
            <Button
              action={() => {
                void musicPlayer.playQueue(songs, 0, { skipDisliked: true })
              }}
              modifiers={modifiers().buttonStyle("plain").padding({ top: 2 })}
            >
              <HStack spacing={5}>
                <Image systemName="play.circle.fill" font="title3" foregroundStyle={ACCENT} />
                <Text font="subheadline" foregroundStyle={ACCENT}>
                  播放全部
                </Text>
              </HStack>
            </Button>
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
              专辑加载失败
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
              {error}
            </Text>
            {error !== LOGIN_EXPIRED_PROMPT ? <Button title="重试" action={() => setReloadToken(v => v + 1)} /> : null}
          </VStack>
        ) : null}

        {!loading && !error && songs.length === 0 ? (
          <EmptyState icon="square.stack" title="这张专辑还没有可播放曲目" />
        ) : null}

        {!loading && !error && songs.length > 0 ? (
          <LazyVStack alignment="leading" spacing={4} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
            {songs.map((song, index) => (
              <PlayableSongRow
                key={`${song.mid}-${index}`}
                index={index}
                mid={song.mid}
                playState={playback?.mid === song.mid ? (playback.playing ? "playing" : "paused") : null}
                title={song.name}
                subtitle={song.singer}
                onPlayIndex={playAtIndex}
                likeSong={song}
                onLikeError={alertLikeError}
              />
            ))}
          </LazyVStack>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
