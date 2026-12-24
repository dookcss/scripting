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
import { SingerItem, SongItem, fetchSingerSongs, isFollowing, setFollowUser } from "../core/api"
import { musicPlayer } from "../core/player-manager"
import { CookieJar } from "../core/cookie"
import { CoverBox } from "./CoverBox"
import { getRequestFailureMessage, LOGIN_EXPIRED_PROMPT } from "./request-feedback"
import { useRemoteImage } from "./useRemoteImage"
import { ACCENT, EmptyState, PlayableSongRow, SkeletonList, alertLikeError, usePlaybackMarker } from "./ui"

export function SingerView({ singer }: { singer: SingerItem }) {
  const dismiss = Navigation.useDismiss()
  const [songs, setSongs] = useState<SongItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const avatar = useRemoteImage(singer.singerPic)
  const playback = usePlaybackMarker()
  const songsRef = useRef(songs)
  songsRef.current = songs
  const playAtIndex = useCallback((index: number) => {
    void musicPlayer.playQueue(songsRef.current, index)
  }, [])

  const [following, setFollowing] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [followError, setFollowError] = useState<string | null>(null)
  const [followQueryToken, setFollowQueryToken] = useState(0)
  const singerMidRef = useRef(singer.singerMid)
  singerMidRef.current = singer.singerMid
  const followOwnerRef = useRef<{ mid: string; busy: boolean; following: boolean | null } | null>(null)

  useEffect(() => {
    const owner = { mid: singer.singerMid, busy: false, following: null as boolean | null }
    followOwnerRef.current = owner
    const jar = CookieJar.load()
    const isCurrent = () => followOwnerRef.current === owner && singerMidRef.current === owner.mid && jar.isCurrentSession()
    setFollowing(null)
    setBusy(false)
    setFollowError(null)
    if (!owner.mid) {
      setFollowError("缺少歌手标识，无法查询关注状态")
    } else {
      isFollowing(owner.mid, jar)
        .then(ok => {
          if (!isCurrent()) return
          owner.following = ok
          setFollowing(ok)
        })
        .catch(err => {
          if (!isCurrent()) return
          setFollowError(getRequestFailureMessage(err, "暂时无法查询关注状态。"))
        })
    }
    return () => {
      if (followOwnerRef.current === owner) followOwnerRef.current = null
    }
  }, [singer.singerMid, followQueryToken])

  function retryFollowQuery(): void {
    if (followOwnerRef.current?.busy) return
    followOwnerRef.current = null
    setFollowQueryToken(value => value + 1)
  }

  function toggleFollow(): void {
    const owner = followOwnerRef.current
    if (!owner || owner.busy || singerMidRef.current !== owner.mid) return
    if (owner.following === null) {
      if (followError && owner.mid) retryFollowQuery()
      return
    }
    const jar = CookieJar.load()
    const isCurrent = () => followOwnerRef.current === owner && singerMidRef.current === owner.mid && jar.isCurrentSession()
    const target = !owner.following
    owner.busy = true
    setBusy(true)
    setFollowError(null)
    void (async () => {
      try {
        const result = await setFollowUser(owner.mid, target, jar)
        if (!isCurrent()) return
        if (!result.ok) {
          setFollowError(result.message)
          void Dialog.alert({ title: target ? "关注失败" : "取消关注失败", message: result.message })
          return
        }
        owner.following = target
        setFollowing(target)
        void Haptics.transient(target ? 0.7 : 0.4, 0.5).catch(() => {})
      } catch (err) {
        if (!isCurrent()) return
        const message = getRequestFailureMessage(err, "暂时无法更新关注状态，请稍后再试。")
        setFollowError(message)
        void Dialog.alert({ title: target ? "关注失败" : "取消关注失败", message })
      } finally {
        owner.busy = false
        if (followOwnerRef.current === owner && singerMidRef.current === owner.mid) setBusy(false)
      }
    })()
  }

  useEffect(() => {
    let cancelled = false
    setSongs([])
    setLoading(true)
    setError(null)

    fetchSingerSongs(singer.singerName)
      .then(result => {
        if (!cancelled && singerMidRef.current === singer.singerMid) setSongs(result)
      })
      .catch(err => {
        if (cancelled || singerMidRef.current !== singer.singerMid) return
        setError(getRequestFailureMessage(err, "艺人歌曲暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (!cancelled && singerMidRef.current === singer.singerMid) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [singer.singerMid, singer.singerName])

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
          <CoverBox image={avatar} size={88} cornerRadius={44} fallbackSymbol="person.fill" />

          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="title2" bold foregroundStyle="label" lineLimit={2}>
              {singer.singerName}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel">
              {loading ? "正在加载…" : `${songs.length} 首热门歌曲`}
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
                    播放全部
                  </Text>
                </HStack>
              </Button>

              <Button
                action={toggleFollow}
                modifiers={modifiers().buttonStyle("plain").opacity(busy || !singer.singerMid || (following === null && !followError) ? 0.45 : 1)}
              >
                <HStack
                  spacing={4}
                  modifiers={modifiers()
                    .padding({ horizontal: 12, vertical: 5 })
                    .background(
                      following !== false
                        ? ("tertiarySystemBackground" as any)
                        : (ACCENT as any),
                    )
                    .clipShape("capsule")
                    .contentShape("capsule")}
                >
                  <Image
                    systemName={following === null ? "arrow.clockwise" : following ? "checkmark" : "plus"}
                    font="caption2"
                    bold
                    foregroundStyle={following !== false ? "secondaryLabel" : "white"}
                  />
                  <Text
                    font="subheadline"
                    bold
                    foregroundStyle={following !== false ? "secondaryLabel" : "white"}
                  >
                    {following === null ? !singer.singerMid ? "无法查询" : followError ? "重试查询" : "…" : following ? "已关注" : "关注"}
                  </Text>
                </HStack>
              </Button>
            </HStack>
            {followError ? (
              <VStack alignment="leading" spacing={4}>
                <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
                  {followError}
                </Text>
                {following !== null ? <Button title="重新查询关注状态" action={retryFollowQuery} /> : null}
              </VStack>
            ) : null}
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

        {!loading && error && !(error === LOGIN_EXPIRED_PROMPT && error === followError) ? (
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
              歌曲加载失败
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
              {error}
            </Text>
          </VStack>
        ) : null}

        {!loading && !error && songs.length === 0 ? (
          <EmptyState icon="music.note" title="没有找到这位歌手的歌曲" />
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
                subtitle={`${song.singer}${song.album ? ` · ${song.album}` : ""}`}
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
