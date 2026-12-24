import { HStack, ProgressView, Spacer, Text, VStack, VideoPlayer, useEffect, useRef, useState } from "scripting"
import { log } from "../../../core/logging/logger"
import { formatDuration } from "../../../core/utils/format"
import { Session } from "../../../domain/account/session"
import { artistService } from "../../../features/artist/artist_service"
import { player as audioPlayer } from "../../../features/player/player"
import { ErrorView } from "../../components/error_view"

const SCREEN_W = Device.screen.width

const VIDEO_H = Math.round((SCREEN_W * 9) / 16)

export function MvPlayerView({
  hash,
  title,
  session,
  artist,
}: {
  hash: string
  title: string
  session: Session | null

  artist?: string
}) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [videoPlayer, setVideoPlayer] = useState<AVPlayer | null>(null)

  const [duration, setDuration] = useState(0)
  const videoPlayerRef = useRef<AVPlayer | null>(null)

  const displayTitle = title.includes(" - ")
    ? title.split(" - ").slice(1).join(" - ")
    : title
  const displayArtist =
    artist ?? (title.includes(" - ") ? title.split(" - ")[0] : undefined)

  const stopVideo = () => {
    const p = videoPlayerRef.current
    if (p) {
      try {
        p.stop()
        p.dispose()
      } catch (e) {
        log.warn("player", "MV 播放器释放异常（忽略）:", e)
      }
      videoPlayerRef.current = null
      setVideoPlayer(null)
      setDuration(0)
    }
  }

  const loadMv = async () => {
    setLoading(true)
    setError(null)

    try {
      if (audioPlayer.getState() === "playing") {
        await audioPlayer.pause()
      }
    } catch (e) {
      log.warn("player", "MV 前暂停音频播放器失败（忽略）:", e)
    }
    try {
      const mvUrl = await artistService.getMvPlaybackUrl(hash, session)
      if (!mvUrl) {
        setError("未获取到 MV 播放地址")
        return
      }
      stopVideo()
      const p = new AVPlayer()
      p.volume = 1
      p.onReadyToPlay = () => {

        setDuration(p.duration)
      }
      p.onError = (message) => {
        log.error("player", "MV 播放错误:", message)
        stopVideo()
        setError(`MV 播放失败：${message}`)
      }
      videoPlayerRef.current = p
      if (p.setSource(mvUrl)) {
        p.play()
        setVideoPlayer(p)
      } else {
        setError("MV 播放器装载地址失败")
      }
      log.info("player", "MV 加载成功:", title)
    } catch (e) {
      log.error("player", "MV 加载异常:", e)
      setError("加载失败，请稍后重试")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMv()
    return () => {
      stopVideo()
    }
  }, [hash])

  return (
    <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} spacing={0} background="#0a0a0a" toolbarColorScheme="dark">
      {loading ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }} spacing={12}>
          <ProgressView tint="#66c4eb" />
          <Text font="caption" foregroundStyle="rgba(255,255,255,0.5)">MV 加载中…</Text>
        </VStack>
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ErrorView message={error} onRetry={() => void loadMv()} />
        </VStack>
      ) : videoPlayer ? (
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} alignment="leading">

          <VideoPlayer player={videoPlayer} frame={{ width: SCREEN_W, height: VIDEO_H }} />

          <VStack alignment="leading" spacing={8} padding={{ horizontal: 16, vertical: 14 }} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font="headline" fontWeight="bold" foregroundStyle="white" lineLimit={2}>
              {displayTitle}
            </Text>
            <HStack spacing={6} alignment="center">
              {displayArtist ? (
                <Text font="subheadline" foregroundStyle="rgba(255,255,255,0.55)" lineLimit={1}>
                  {displayArtist}
                </Text>
              ) : null}
              {displayArtist && duration > 0 ? (
                <Text font="subheadline" foregroundStyle="rgba(255,255,255,0.35)">·</Text>
              ) : null}
              {duration > 0 ? (
                <Text font="subheadline" foregroundStyle="rgba(255,255,255,0.55)">
                  {formatDuration(duration)}
                </Text>
              ) : null}
            </HStack>
          </VStack>

          <Spacer />
        </VStack>
      ) : null}
    </VStack>
  )
}
