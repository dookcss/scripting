import {
  Button,
  HStack,
  Image,
  NavigationStack,
  ProgressView,
  Rectangle,
  ScrollView,
  ScrollViewReader,
  Spacer,
  Text,
  TimelineCanvas,
  VStack,
  ZStack,
  useColorScheme,
  useObservable,
  useEffect,
  useState,
  useRef,
} from "scripting"
import type { LinearGradient } from "scripting"
import { settings, MusicQuality } from "../../../core/config/settings"
import { log } from "../../../core/logging/logger"
import { formatDuration, formatPlayModeIcon } from "../../../core/utils/format"
import { normalizeImageUrl } from "../../../domain/music/models"
import { libraryService } from "../../../features/library/library_service"
import { CommentItem, loadSongComments } from "../../../features/player/comments_service"
import { player, LyricLine } from "../../../features/player/player"
import { usePlayerState, usePlayerProgress, setProgressPaused, dismissPlayer } from "../../../features/player/player_context"
import { dislikeService } from "../../../features/player/dislike_service"
import { QueueDetail } from "../library/components/queue_detail"
import { ACCENT } from "../../theme/theme"

type PlayerTab = "cover" | "lyrics" | "comments"

const SCREEN_W = Device.screen.width
const CMT_PAD_H = 20
const CMT_CONTENT_W = SCREEN_W - CMT_PAD_H * 2
const CMT_AVATAR = 38
const CMT_GAP = 12
const CMT_TEXT_W = CMT_CONTENT_W - CMT_AVATAR - CMT_GAP

const LYRIC_PAD_H = 28
const LYRIC_CONTENT_W = SCREEN_W - LYRIC_PAD_H * 2

const TITLE_PAD_H = 24
const TITLE_CONTENT_W = SCREEN_W - TITLE_PAD_H * 2

const CTRL_PAD_H = 20

const TOTAL_BAR_W = Math.min(340, SCREEN_W - CTRL_PAD_H * 2)
const BAR_ICON_W = 36
const BAR_GAP = 12

const TRACK_W = TOTAL_BAR_W - BAR_ICON_W - BAR_GAP
const PRO_THUMB = 16
const VOL_THUMB = 14

function ViewTabs({
  tab,
  onChange,
}: {
  tab: PlayerTab
  onChange: (t: PlayerTab) => void
}) {
  const items: { key: PlayerTab; label: string; icon: string }[] = [
    { key: "cover", label: "封面", icon: "opticaldisc" },
    { key: "lyrics", label: "歌词", icon: "quote.bubble" },
    { key: "comments", label: "评论", icon: "text.bubble" },
  ]
  return (
    <HStack
      spacing={0}
      background="rgba(118,118,128,0.16)"
      clipShape={{ type: "rect", cornerRadius: 18 }}
      padding={3}
    >
      {items.map((it) => {
        const active = tab === it.key
        return (
          <Button
            key={it.key}
            buttonStyle="plain"
            padding={{ horizontal: 18, vertical: 8 }}
            background={active ? "rgba(255,255,255,0.22)" : "clear"}
            clipShape={{ type: "rect", cornerRadius: 15 }}
            action={() => onChange(it.key)}
          >
            <HStack spacing={5}>
              <Image
                systemName={it.icon}
                font={12}
                foregroundStyle={active ? ACCENT : "rgba(255,255,255,0.55)"}
              />
              <Text
                font="caption"
                fontWeight={active ? "semibold" : "regular"}
                foregroundStyle={active ? "white" : "rgba(255,255,255,0.55)"}
              >
                {it.label}
              </Text>
            </HStack>
          </Button>
        )
      })}
    </HStack>
  )
}

function CoverVinylView({ coverUrl, isPlaying }: { coverUrl?: string; isPlaying: boolean }) {
  const [img, setImg] = useState<UIImage | null>(null)
  const imgRef = useRef<UIImage | null>(null)

  const angleRef = useRef(0)
  const lastTimeRef = useRef<number | null>(null)

  useEffect(() => {
    imgRef.current = null
    setImg(null)
    if (!coverUrl) return
    let cancelled = false
    UIImage.fromURL(coverUrl)
      .then((u) => {
        if (!cancelled && u) {
          imgRef.current = u
          setImg(u)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [coverUrl])

  return (
    <VStack alignment="center" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} padding={{ top: 70 }}>
      <Spacer />
      <TimelineCanvas
        frame={{ width: 300, height: 300 }}
        paused={!isPlaying}
        schedule="animation"
        opaque={false}
        shadow={{ color: "rgba(0,0,0,0.5)", radius: 28, x: 0, y: 14 }}
        draw={(ctx, size, time) => {
          const cx = size.width / 2
          const cy = size.height / 2
          const r = Math.min(size.width, size.height) / 2
          const side = r * 0.68

          if (lastTimeRef.current === null) {
            lastTimeRef.current = time
          }
          let dt = time - lastTimeRef.current
          lastTimeRef.current = time

          if (!isPlaying || dt < 0 || dt > 0.2) {
            dt = 0
          }

          const step = (dt >= 0.8) ? (dt * 0.3) : (dt * 18.0)
          angleRef.current = (angleRef.current + step) % 360
          const deg = angleRef.current

          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate((deg * Math.PI) / 180)

          ctx.fillStyle = "#121316"
          ctx.beginPath()
          ctx.arc(0, 0, r, 0, Math.PI * 2)
          ctx.fill()

          ctx.strokeStyle = "rgba(255,255,255,0.08)"
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2)
          ctx.stroke()

          ctx.lineWidth = 0.8
          for (let rr = side + 4; rr <= r * 0.97; rr += 5) {
            const isBandEdge = Math.floor(rr) % 25 === 0
            ctx.strokeStyle = isBandEdge ? "rgba(90,90,95,0.4)" : "rgba(50,50,55,0.3)"
            ctx.beginPath()
            ctx.arc(0, 0, rr, 0, Math.PI * 2)
            ctx.stroke()
          }

          ctx.save()
          ctx.beginPath()
          ctx.arc(0, 0, side, 0, Math.PI * 2)
          ctx.clip()
          if (imgRef.current) {
            ctx.drawImage({ image: imgRef.current }, -side, -side, side * 2, side * 2)
          } else {
            ctx.fillStyle = "rgba(255,255,255,0.25)"
            ctx.drawImage({ systemName: "music.note" }, -side, -side, side * 2, side * 2)
          }
          ctx.restore()

          ctx.strokeStyle = "rgba(224, 182, 106, 0.75)"
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(0, 0, side, 0, Math.PI * 2)
          ctx.stroke()

          ctx.fillStyle = "#121212"
          ctx.beginPath()
          ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2)
          ctx.fill()

          ctx.strokeStyle = "rgba(235, 195, 115, 0.85)"
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2)
          ctx.stroke()

          ctx.fillStyle = "#000000"
          ctx.beginPath()
          ctx.arc(0, 0, r * 0.04, 0, Math.PI * 2)
          ctx.fill()

          ctx.strokeStyle = "rgba(240, 205, 130, 0.9)"
          ctx.lineWidth = 0.8
          ctx.beginPath()
          ctx.arc(0, 0, r * 0.04, 0, Math.PI * 2)
          ctx.stroke()

          ctx.restore()
        }}
      />
      <Spacer />
    </VStack>
  )
}

function LyricsView({ lyrics, currentTime }: { lyrics: LyricLine[]; currentTime: number }) {
  const [activeIdx, setActiveIdx] = useState(-1)
  const proxyRef = useRef<{
    scrollTo: (id: string | number, anchor?: "top" | "center" | "bottom" | "topLeading" | "topTrailing" | "bottomLeading" | "bottomTrailing" | "leading" | "trailing" | "zero") => void
  } | null>(null)

  useEffect(() => {
    let next = -1
    for (let i = 0; i < lyrics.length; i++) {
      if (currentTime >= lyrics[i].time) next = i
      else break
    }
    setActiveIdx(next)
  }, [currentTime, lyrics])

  useEffect(() => {
    if (activeIdx < 0 || !proxyRef.current) return
    proxyRef.current.scrollTo(`lyric-${activeIdx}`, "center")
  }, [activeIdx])

  if (lyrics.length === 0) {
    return (
      <VStack alignment="center" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Spacer />
        <Image systemName="quote.bubble" font={36} foregroundStyle="rgba(255,255,255,0.25)" />
        <Text foregroundStyle="rgba(255,255,255,0.5)" padding={{ top: 12 }}>暂无歌词</Text>
        <Spacer />
      </VStack>
    )
  }

  return (
    <ScrollViewReader>
        {(proxy) => {
          proxyRef.current = proxy
          return (
            <ScrollView axes="vertical" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} clipped={true}
            mask={
              <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
                <VStack
                  frame={{ maxWidth: "infinity", minHeight: 60 }}
                  background={{
                    colors: ["clear", "black"],
                    startPoint: "top",
                    endPoint: "bottom",
                  } as LinearGradient}
                />
                <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background="black" />
                <VStack
                  frame={{ maxWidth: "infinity", minHeight: 60 }}
                  background={{
                    colors: ["black", "clear"],
                    startPoint: "top",
                    endPoint: "bottom",
                  } as LinearGradient}
                />
              </VStack>
            }>
              <VStack alignment="center" spacing={18} padding={{ vertical: 48, horizontal: LYRIC_PAD_H }} frame={{ width: SCREEN_W }}>
                {lyrics.map((line, idx) => {
                  const active = idx === activeIdx
                  return (
                    <Text
                      key={`lyric-${idx}`}
                      font={active ? "headline" : "body"}
                      fontWeight={active ? "bold" : "regular"}
                      foregroundStyle={active ? ACCENT : "rgba(255,255,255,0.5)"}
                      multilineTextAlignment="center"
                      frame={{ width: LYRIC_CONTENT_W }}
                    >
                      {line.text}
                    </Text>
                  )
                })}
              </VStack>
            </ScrollView>
          )
        }}
      </ScrollViewReader>
  )
}

function CommentRow({ item }: { item: CommentItem }) {
  const avatarPlaceholder = (
    <VStack
      frame={{ width: CMT_AVATAR, height: CMT_AVATAR }}
      background="rgba(255,255,255,0.08)"
      clipShape={{ type: "rect", cornerRadius: CMT_AVATAR / 2 }}
      alignment="center"
    >
      <Image systemName="person.fill" font={16} foregroundStyle="rgba(255,255,255,0.35)" />
    </VStack>
  )

  return (
    <HStack spacing={CMT_GAP} alignment="top" frame={{ width: CMT_CONTENT_W, alignment: "topLeading" }}>
      {item.user_pic ? (
        <Image
          imageUrl={normalizeImageUrl(item.user_pic)!}
          resizable={true}
          scaleToFill={true}
          frame={{ width: CMT_AVATAR, height: CMT_AVATAR }}
          clipShape={{ type: "rect", cornerRadius: CMT_AVATAR / 2 }}
          placeholder={avatarPlaceholder}
        />
      ) : (
        avatarPlaceholder
      )}
      <VStack spacing={4} alignment="leading" frame={{ width: CMT_TEXT_W, alignment: "topLeading" }}>
        <HStack spacing={8} frame={{ width: CMT_TEXT_W }}>
          <Text font="subheadline" fontWeight="semibold" foregroundStyle="white" lineLimit={1}>
            {item.user_name || "匿名用户"}
          </Text>
          <Spacer />
          {item.like_num ? (
            <HStack spacing={4}>
              <Image systemName="hand.thumbsup" font={11} foregroundStyle="rgba(255,255,255,0.4)" />
              <Text font="caption" foregroundStyle="rgba(255,255,255,0.4)">{item.like_num}</Text>
            </HStack>
          ) : null}
        </HStack>
        <Text
          font="subheadline"
          foregroundStyle="rgba(255,255,255,0.78)"
          multilineTextAlignment="leading"
          lineLimit={4}
          frame={{ width: CMT_TEXT_W, alignment: "leading" }}
        >
          {item.content}
        </Text>
        <Text
          font="caption2"
          foregroundStyle="rgba(255,255,255,0.35)"
          frame={{ width: CMT_TEXT_W, alignment: "leading" }}
        >
          {item.addtime || ""}
        </Text>
      </VStack>
    </HStack>
  )
}

function CommentsView({ albumAudioId }: { albumAudioId: string }) {
  const [comments, setComments] = useState<CommentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)

  const load = async (nextPage: number) => {
    setLoading(true)
    setError(null)
    try {
      log.info("player", "加载评论: mixsongid=", albumAudioId, "page=", nextPage)
      const res = await loadSongComments(albumAudioId, nextPage, 20)
      if (res && res.status === 1) {
        const list = [...(res.weightList || []), ...(res.list || [])]
        setComments(nextPage === 1 ? list : (prev) => [...prev, ...list])
        setTotal(res.count ?? 0)
        setHasMore(list.length >= 20)
        setPage(nextPage)
      } else if (res && res.err_code === 10002) {

        setComments([])
        setTotal(0)
        setHasMore(false)
        setError(null)
      } else {
        setError("评论加载失败")
      }
    } catch (e) {
      log.error("player", "评论异常:", e)
      setError("评论加载失败，请稍后重试")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load(1)
  }, [albumAudioId])

  return (
    <VStack alignment="center" spacing={0} frame={{ width: SCREEN_W, maxHeight: "infinity" }}>
      <HStack spacing={8} padding={{ horizontal: 20, vertical: 10 }} frame={{ width: SCREEN_W }}>
        <Text font="headline" fontWeight="bold" foregroundStyle="white">
          评论
        </Text>
        {total > 0 ? (
          <Text font="caption" foregroundStyle="rgba(255,255,255,0.5)">
            共 {total} 条
          </Text>
        ) : null}
        <Spacer />
      </HStack>

      {loading && comments.length === 0 ? (
        <VStack alignment="center" frame={{ width: CMT_CONTENT_W, maxHeight: "infinity" }}>
          <Spacer />
          <ProgressView tint={ACCENT} />
          <Spacer />
        </VStack>
      ) : error && comments.length === 0 ? (
        <VStack alignment="center" spacing={12} frame={{ width: CMT_CONTENT_W, maxHeight: "infinity" }}>
          <Spacer />
          <Image systemName="exclamationmark.bubble" font={36} foregroundStyle="rgba(255,255,255,0.3)" />
          <Text foregroundStyle="rgba(255,255,255,0.5)">{error}</Text>
          <Button title="重试" tint={ACCENT} buttonStyle="bordered" action={() => void load(1)} />
          <Spacer />
        </VStack>
      ) : comments.length === 0 ? (
        <VStack alignment="center" frame={{ width: CMT_CONTENT_W, maxHeight: "infinity" }}>
          <Spacer />
          <Image systemName="text.bubble" font={36} foregroundStyle="rgba(255,255,255,0.25)" />
          <Text foregroundStyle="rgba(255,255,255,0.5)" padding={{ top: 12 }}>暂无评论</Text>
          <Spacer />
        </VStack>
      ) : (
        <ScrollView frame={{ width: CMT_CONTENT_W, maxHeight: "infinity" }}>
          <VStack spacing={20} padding={{ vertical: 8 }} frame={{ width: CMT_CONTENT_W }}>
            {comments.map((c) => (
              <CommentRow key={`cmt-${c.id}`} item={c} />
            ))}
            {loading ? <ProgressView tint={ACCENT} /> : null}
            {!loading && hasMore ? (
              <HStack padding={{ vertical: 8 }}>
                <Spacer />
                <Button title="加载更多" tint={ACCENT} buttonStyle="bordered" action={() => void load(page + 1)} />
                <Spacer />
              </HStack>
            ) : null}
          </VStack>
        </ScrollView>
      )}
    </VStack>
  )
}

function BottomControls({
  currentTime,
  duration,
  isPlaying,
  playMode,
  trackId,
  onOpenQueue,
  onDismiss,
}: {
  currentTime: number
  duration: number
  isPlaying: boolean
  playMode: string
  trackId: string
  onOpenQueue?: () => void
  onDismiss?: () => void
}) {
  const togglePlayMode = () => {
    const modes = ["sequential", "shuffle", "repeat-one", "repeat-all"]
    const next = (modes.indexOf(playMode) + 1) % modes.length
    player.setPlayMode(modes[next] as "sequential" | "shuffle" | "repeat-one" | "repeat-all")
  }

  const handleClose = () => {
    if (onDismiss) onDismiss()
    dismissPlayer()
  }

  const [fav, setFav] = useState(false)
  const [quality, setQuality] = useState<MusicQuality>(() => settings.getQuality())

  const qualityLabels: Record<MusicQuality, string> = {
    flac: "SQ 无损",
    high: "超高品质",
    "320": "HQ 高品质",
    "128": "标准品质",
  }

  const handleSelectQuality = async () => {
    const options: { value: MusicQuality; label: string }[] = [
      { value: "flac", label: "SQ 无损音质 (FLAC)" },
      { value: "high", label: "超高品质 (High)" },
      { value: "320", label: "HQ 高品质 (320 kbps)" },
      { value: "128", label: "标准品质 (128 kbps)" },
    ]
    const idx = await Dialog.actionSheet({
      title: "音质选择",
      message: "切换默认播放音质（当前曲目将按新音质重播）",
      actions: options.map((o) => ({ label: `${o.label}${o.value === quality ? "  ✓" : ""}` })),
      cancelButton: true,
    })
    if (idx !== null && idx >= 0 && idx < options.length) {
      const chosen = options[idx].value
      settings.setQuality(chosen)
      setQuality(chosen)
      const cur = player.getCurrentMusic()
      if (cur) void player.play(cur)
    }
  }

  const handleMore = async () => {
    const cur = player.getCurrentMusic()
    if (!cur) return
    const isDisliked = dislikeService.isDisliked(cur)
    const actions = [
      { label: "复制歌曲名称与歌手" },
      { label: isDisliked ? "取消不喜欢标记" : "不感兴趣 / 标记为不喜欢" },
      { label: "重新载入当前歌曲" },
      { label: "查看歌曲详细参数" },
    ]
    const idx = await Dialog.actionSheet({
      title: cur.title,
      message: cur.artist || "酷狗音乐",
      actions,
      cancelButton: true,
    })
    if (idx === 0) {
      Pasteboard.setString(`${cur.title} - ${cur.artist}`)
      Haptics.transient(0.8, 0.8).catch(() => {})
    } else if (idx === 1) {
      if (isDisliked) {
        dislikeService.undislike(cur)
        Haptics.transient(0.5, 0.5).catch(() => {})
        await Dialog.alert({
          title: "已取消不喜欢",
          message: `《${cur.title}》已从不喜欢列表中移除。`,
        })
      } else {
        dislikeService.dislike(cur)

        if (fav) void toggleFavorite()
        Haptics.transient(0.8, 0.8).catch(() => {})

        void player.next()
      }
    } else if (idx === 2) {
      void player.play(cur)
    } else if (idx === 3) {
      Dialog.alert({
        title: "歌曲详细参数",
        message: `歌名: ${cur.title}\n歌手: ${cur.artist}\nHash: ${cur.hash}\n时长: ${formatDuration(cur.duration)}\n音质档位: ${qualityLabels[quality] || quality}\n状态: ${isDisliked ? "已标记不喜欢" : "正常"}`,
      })
    }
  }

  useEffect(() => {
    let cancelled = false
    setFav(false)
    libraryService.getTrack(trackId).then((track) => {
      if (!cancelled) setFav(track?.isFavorite ?? false)
    })
    return () => { cancelled = true }
  }, [trackId])

  const toggleFavorite = async () => {
    try {
      const next = await libraryService.toggleFavorite(trackId)
      setFav(next)
    } catch (e) {
      log.warn("player", "切换收藏状态失败:", e)
    }
  }

  const [dragging, setDragging] = useState(false)

  const [dragRatio, setDragRatio] = useState(0)
  const dragRatioRef = useRef(0)
  const draggingRef = useRef(false)

  const progressMax = duration > 0 ? duration : 1
  const progressValue = dragging
    ? dragRatio * progressMax
    : Math.min(currentTime, progressMax)
  const progressRatio = progressMax > 0 ? progressValue / progressMax : 0

  const [vol, setVol] = useState(() => player.getVolume())
  const [muted, setMuted] = useState(vol <= 0)
  const lastVolRef = useRef(vol > 0 ? vol : 0.6)

  const applyVolumeFromX = (x: number) => {
    const r = Math.max(0, Math.min(1, (x - VOL_THUMB / 2) / (TRACK_W - VOL_THUMB)))
    setVol(r)
    if (r > 0) {
      lastVolRef.current = r
      if (muted) setMuted(false)
    } else {
      setMuted(true)
    }
    player.setVolume(r)
  }

  const toggleMute = () => {
    if (muted || vol <= 0) {
      const restore = lastVolRef.current
      setVol(restore)
      setMuted(false)
      player.setVolume(restore)
    } else {
      lastVolRef.current = vol
      setVol(0)
      setMuted(true)
      player.setVolume(0)
    }
  }

  return (
    <VStack spacing={10} padding={{ horizontal: CTRL_PAD_H, bottom: 4 }}>

      <VStack spacing={0}>
        <HStack spacing={0} frame={{ width: TOTAL_BAR_W }}>
          <Button buttonStyle="plain" frame={{ width: 36, alignment: "leading" }} action={() => {}}>
            <Image systemName="waveform" font={18} foregroundStyle="rgba(255,255,255,0.6)" />
          </Button>
          <Spacer minLength={12} />
          <VStack
            frame={{ width: TOTAL_BAR_W - 36 - 12, height: 30 }}
            contentShape="rect"
            onDragGesture={{
              minDistance: 0,
              coordinateSpace: "local",
              onChanged: (g) => {
                const ratio = Math.max(0, Math.min(1, (g.location.x - PRO_THUMB / 2) / (TOTAL_BAR_W - 48 - PRO_THUMB)));
                dragRatioRef.current = ratio;
                if (!draggingRef.current) { draggingRef.current = true; setDragging(true); setProgressPaused(true); }
                setDragRatio(ratio);
              },
              onEnded: () => {
                draggingRef.current = false; setDragging(false); setProgressPaused(false);
                player.seek(dragRatioRef.current * progressMax);
              },
            }}
          >
            <ZStack alignment="leading">
              <HStack frame={{ width: TOTAL_BAR_W - 48, height: 6 }} background="rgba(255,255,255,0.22)" clipShape={{ type: "rect", cornerRadius: 3 }} />
              <HStack frame={{ width: Math.max(0, progressRatio * (TOTAL_BAR_W - 48)), height: 6 }} background={ACCENT} clipShape={{ type: "rect", cornerRadius: 3 }} />
              <HStack padding={{ leading: progressRatio * (TOTAL_BAR_W - 48 - PRO_THUMB) }}>
                <VStack frame={{ width: dragging ? PRO_THUMB + 4 : PRO_THUMB, height: dragging ? PRO_THUMB + 4 : PRO_THUMB }} background={dragging ? "white" : ACCENT} clipShape={{ type: "rect", cornerRadius: (dragging ? PRO_THUMB + 4 : PRO_THUMB) / 2 }} shadow={{ color: "rgba(0,0,0,0.35)", radius: 3, x: 0, y: 1 }} />
              </HStack>
            </ZStack>
          </VStack>
        </HStack>

        <HStack spacing={0} frame={{ width: TOTAL_BAR_W }}>
          <Spacer minLength={48} />
          <HStack frame={{ width: TOTAL_BAR_W - 48 }}>
            <Text font={12} monospacedDigit foregroundStyle={dragging ? "white" : "rgba(255,255,255,0.7)"}>{formatDuration(progressValue)}</Text>
            <Spacer />
            <Text font={12} monospacedDigit foregroundStyle="rgba(255,255,255,0.7)">{duration > 0 ? formatDuration(duration) : "--:--"}</Text>
          </HStack>
        </HStack>
      </VStack>

      <HStack spacing={0} frame={{ width: TOTAL_BAR_W }} padding={{ vertical: 12 }}>
        <Button buttonStyle="plain" frame={{ width: 36, alignment: "leading" }} action={togglePlayMode}>
          <Image systemName={formatPlayModeIcon(playMode)} font={22} foregroundStyle="rgba(255,255,255,0.6)" />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 44 }} action={() => void player.previous()}>
          <Image systemName="backward.fill" font={30} foregroundStyle="white" />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 80 }} action={() => void player.togglePlay()}>
          <Image systemName={isPlaying ? "pause.circle.fill" : "play.circle.fill"} font={72} foregroundStyle="white" />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 44 }} action={() => void player.next()}>
          <Image systemName="forward.fill" font={30} foregroundStyle="white" />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 36, alignment: "trailing" }} action={() => void toggleFavorite()}>
          <Image systemName={fav ? "heart.fill" : "heart"} font={26} foregroundStyle={fav ? "#ff3b30" : ACCENT} />
        </Button>
      </HStack>

      <HStack spacing={0} frame={{ width: TOTAL_BAR_W }}>
        <Button buttonStyle="plain" frame={{ width: 36, alignment: "leading" }} action={toggleMute}>
          <Image systemName={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} font={18} foregroundStyle={muted ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.6)"} />
        </Button>
        <Spacer minLength={12} />
        <VStack
          frame={{ width: TOTAL_BAR_W - 36 - 12, height: 30 }}
          contentShape="rect"
          onDragGesture={{ minDistance: 0, coordinateSpace: "local", onChanged: (g) => applyVolumeFromX(g.location.x) }}
        >
          <ZStack alignment="leading">
            <HStack frame={{ width: TOTAL_BAR_W - 48, height: 6 }} background="rgba(255,255,255,0.18)" clipShape={{ type: "rect", cornerRadius: 3 }} />
            <HStack frame={{ width: Math.max(0, vol * (TOTAL_BAR_W - 48)), height: 6 }} background="rgba(255,255,255,0.9)" clipShape={{ type: "rect", cornerRadius: 3 }} />
            <HStack padding={{ leading: vol * (TOTAL_BAR_W - 48 - VOL_THUMB) }}>
              <VStack frame={{ width: VOL_THUMB, height: VOL_THUMB }} background="white" clipShape={{ type: "rect", cornerRadius: VOL_THUMB / 2 }} shadow={{ color: "rgba(0,0,0,0.35)", radius: 3, x: 0, y: 1 }} />
            </HStack>
          </ZStack>
        </VStack>
      </HStack>

      <HStack spacing={0} frame={{ width: TOTAL_BAR_W }} padding={{ top: 12 }}>
        <Button buttonStyle="plain" frame={{ width: 36, alignment: "leading" }} action={handleSelectQuality}>
          <Image systemName="sparkles" font={21} foregroundStyle={quality === "flac" ? ACCENT : "rgba(255,255,255,0.65)"} />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 44 }} action={handleMore}>
          <Image systemName="ellipsis" font={21} fontWeight="medium" foregroundStyle="rgba(255,255,255,0.65)" />
        </Button>
        <Spacer />
        <Button buttonStyle="plain" frame={{ width: 36, alignment: "trailing" }} action={onOpenQueue ?? (() => {})}>
          <Image systemName="list.bullet" font={21} fontWeight="medium" foregroundStyle="rgba(255,255,255,0.65)" />
        </Button>
      </HStack>

      <HStack frame={{ maxWidth: "infinity" }} alignment="center" padding={{ top: 8, bottom: 0 }}>
        <Spacer />
        <Button buttonStyle="plain" action={handleClose}>
          <HStack spacing={4} alignment="center">
            <Image systemName="chevron.compact.down" font={12} foregroundStyle="rgba(255,255,255,0.35)" />
            <Text font="caption2" foregroundStyle="rgba(255,255,255,0.38)">下拉即可关闭播放窗口</Text>
          </HStack>
        </Button>
        <Spacer />
      </HStack>
    </VStack>

  )
}

export function PlayerView({ onDismiss }: { onDismiss?: () => void } = {}) {
  const scheme = useColorScheme()
  const dark = scheme === "dark"

  const handleDismiss = () => {
    if (onDismiss) onDismiss()
    dismissPlayer()
  }

  const { currentMusic, playMode, isPlaying, lyrics } = usePlayerState()
  const { currentTime, duration } = usePlayerProgress()
  const tab = useObservable<PlayerTab>("cover")
  const showQueue = useObservable(false)
  const blurredBgRef = useRef<UIImage | null>(null)
  const [blurTick, setBlurTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    if (!currentMusic?.coverUrl) {
      blurredBgRef.current = null
      setBlurTick((t) => t + 1)
      return () => {}
    }
    UIImage.fromURL(currentMusic.coverUrl)
      .then((img) => {
        if (cancelled) return
        blurredBgRef.current = img?.blurred(72) ?? null
        setBlurTick((t) => t + 1)
      })
      .catch(() => {
        if (!cancelled) {
          blurredBgRef.current = null
          setBlurTick((t) => t + 1)
        }
      })
    return () => { cancelled = true }
  }, [currentMusic?.coverUrl])

  void blurTick

  if (!currentMusic) {
    return (
      <ZStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        preferredColorScheme="dark"
      >
        <Rectangle
          fill="#0d0d10"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />
        <VStack
          alignment="center"
          spacing={18}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          contentShape="rect"
          onDragGesture={{
            coordinateSpace: "local",
            minDistance: 8,
            onEnded: (g) => {
              if (g.translation.height > 35 && g.translation.height > Math.abs(g.translation.width)) {
                handleDismiss()
              }
            },
          }}
        >
          <Spacer />
          <Image systemName="music.note.list" font={56} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无歌曲播放</Text>
          <Spacer />
        </VStack>
      </ZStack>
    )
  }

  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      preferredColorScheme="dark"
      sheet={{
        isPresented: showQueue,
        content: (
          <NavigationStack>
            <VStack
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              toolbar={{
                confirmationAction: (
                  <Button
                    title="完成"
                    buttonStyle="borderedProminent"
                    tint={ACCENT}
                    action={() => showQueue.setValue(false)}
                  />
                ),
              }}
            >
              <QueueDetail />
            </VStack>
          </NavigationStack>
        ),
      }}
    >

      <Rectangle
        fill="#0d0d10"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        ignoresSafeArea={{ regions: "all", edges: "all" }}
      />

      {blurredBgRef.current ? (
        <Image
          image={blurredBgRef.current}
          resizable={true}
          scaleToFill={true}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />
      ) : null}

      <Rectangle
        fill="rgba(10,10,14,0.72)"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        ignoresSafeArea={{ regions: "all", edges: "all" }}
      />

      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        padding={{ top: 14, bottom: 8 }}
        ignoresSafeArea={{ edges: "bottom" }}
        contentShape="rect"
        onDragGesture={{
          coordinateSpace: "local",
          minDistance: 8,
          onEnded: (g) => {
            if (g.translation.height > 35 && g.translation.height > Math.abs(g.translation.width)) {
              handleDismiss()
            }
          },
        }}
      >
        <VStack
          alignment="center"
          spacing={4}
          padding={{ top: 12, bottom: 10 }}
        >

          <Text
            font="title2"
            fontWeight="bold"
            foregroundStyle="white"
            lineLimit={{ max: 2, reservesSpace: true }}
            frame={{ width: TITLE_CONTENT_W, alignment: "center" }}
          >
            {currentMusic.title}
          </Text>
          <Text
            font="body"
            foregroundStyle="rgba(255,255,255,0.65)"
            lineLimit={1}
            frame={{ width: TITLE_CONTENT_W, alignment: "center" }}
          >
            {currentMusic.artist}
          </Text>
        </VStack>

        <HStack padding={{ vertical: 6 }}>
          <Spacer />
          <ViewTabs tab={tab.value} onChange={(t) => tab.setValue(t)} />
          <Spacer />
        </HStack>

        <VStack
          alignment="center"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          contentShape="rect"
          onDragGesture={{
            coordinateSpace: "local",
            minDistance: 8,
            onEnded: (g) => {
              if (g.translation.height > 35 && g.translation.height > Math.abs(g.translation.width)) {
                handleDismiss()
              }
            },
          }}
        >
          {tab.value === "cover" ? (
            <CoverVinylView coverUrl={currentMusic.coverUrl} isPlaying={isPlaying} />
          ) : tab.value === "lyrics" ? (
            <LyricsView lyrics={lyrics} currentTime={currentTime} />
          ) : (
            <CommentsView key={currentMusic.id} albumAudioId={currentMusic.albumAudioId} />
          )}
        </VStack>

        <BottomControls
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          playMode={playMode}
          trackId={currentMusic.id}
          onOpenQueue={() => showQueue.setValue(true)}
          onDismiss={handleDismiss}
        />
      </VStack>
    </ZStack>
  )
}
