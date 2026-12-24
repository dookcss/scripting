import {
  Button,
  HStack,
  Image,
  List,
  ScrollViewReader,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useState,
  useRef,
} from "scripting"
import type { ScrollViewProxy } from "scripting"
import { log } from "../../../../core/logging/logger"
import { formatDuration, formatPlayModeIcon } from "../../../../core/utils/format"
import { Track, normalizeImageUrl } from "../../../../domain/music/models"
import { player, PlayMode } from "../../../../features/player/player"
import { usePlayerState } from "../../../../features/player/player_context"
import { ACCENT } from "../../../theme/theme"

function renderQueueTrackRow({
  track,
  index,
  isCurrent,
  onPlay,
  onRemove,
}: {
  track: Track
  index: number
  isCurrent: boolean
  onPlay: () => void
  onRemove: () => void
}) {
  const cover = normalizeImageUrl(track.coverUrl)

  return (
    <HStack
      key={`queue-item-${index}`}
      tag={index}
      spacing={12}
      padding={{ vertical: 8, horizontal: 14 }}
      background={isCurrent ? "rgba(102, 196, 235, 0.12)" : undefined}
      clipShape={{ type: "rect", cornerRadius: 10 }}
      alignment="center"
      contentShape="rect"
      overlay={
        <HStack
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          contentShape="rect"
          onTapGesture={onPlay}
        >
          <Spacer />
          <Button buttonStyle="plain" action={onRemove}>
            <Image
              systemName="minus.circle"
              font={15}
              foregroundStyle="tertiaryLabel"
              frame={{ width: 28, height: 28 }}
            />
          </Button>
        </HStack>
      }
    >

      <VStack frame={{ width: 22 }} alignment="center">
        {isCurrent ? (
          <Image systemName="waveform" font={14} foregroundStyle={ACCENT} />
        ) : (
          <Text font="caption" monospacedDigit foregroundStyle="secondaryLabel">
            {index + 1}
          </Text>
        )}
      </VStack>

      {cover ? (
        <Image
          imageUrl={cover}
          resizable={true}
          scaleToFill={true}
          frame={{ width: 42, height: 42 }}
          clipShape={{ type: "rect", cornerRadius: 6 }}
        />
      ) : (
        <VStack
          frame={{ width: 42, height: 42 }}
          background="secondarySystemFill"
          clipShape={{ type: "rect", cornerRadius: 6 }}
          alignment="center"
        >
          <Image systemName="music.note" font={16} foregroundStyle="secondaryLabel" />
        </VStack>
      )}

      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text
          lineLimit={1}
          font="subheadline"
          fontWeight={isCurrent ? "semibold" : "medium"}
          foregroundStyle={isCurrent ? ACCENT : "label"}
        >
          {track.title}
        </Text>
        <Text lineLimit={1} font="caption" foregroundStyle="secondaryLabel">
          {track.artist}
        </Text>
      </VStack>

      {track.duration > 0 && !isCurrent ? (
        <Text font="caption2" monospacedDigit foregroundStyle="tertiaryLabel">
          {formatDuration(track.duration)}
        </Text>
      ) : (
        <VStack frame={{ width: 28, height: 28 }} />
      )}
    </HStack>
  )
}

export function QueueDetail() {
  const { currentMusic: ctxMusic, currentIndex: ctxIndex } = usePlayerState()
  const [queue, setQueue] = useState<Track[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [currentMusic, setCurrentMusic] = useState<Track | null>(() => player.getCurrentMusic())
  const [playMode, setPlayMode] = useState<PlayMode>(() => player.getPlayMode())
  const proxyRef = useRef<ScrollViewProxy | null>(null)

  const activeMusic = ctxMusic || currentMusic || player.getCurrentMusic()
  const activeIndex = activeMusic
    ? queue.findIndex((t) => t.id === activeMusic.id || (t.hash && t.hash === activeMusic.hash))
    : (ctxIndex >= 0 ? ctxIndex : (currentIndex >= 0 ? currentIndex : player.getCurrentIndex()))

  const scrollToActive = () => {
    if (proxyRef.current && activeIndex >= 0) {
      log.info("queue", "滚动定位到当前播放歌曲:", activeIndex, `queue-item-${activeIndex}`)
      proxyRef.current.scrollTo(`queue-item-${activeIndex}`, "center")
      Haptics.transient(0.7, 0.7).catch(() => {})
    }
  }

  useEffect(() => {
    const unsubscribe = player.on({
      onQueueChange: (q) => setQueue(q ? [...q] : []),
      onMusicChange: (m) => {
        setCurrentMusic(m ?? null)
        setCurrentIndex(player.getCurrentIndex())
      },
      onStateChange: () => {
        setCurrentMusic(player.getCurrentMusic())
        setCurrentIndex(player.getCurrentIndex())
      },
      onPlayModeChange: (m) => setPlayMode(m),
    })
    setQueue(player.getQueue() ? [...player.getQueue()] : [])
    setCurrentMusic(player.getCurrentMusic())
    setCurrentIndex(player.getCurrentIndex())
    setPlayMode(player.getPlayMode())

    const timer = setTimeout(() => {
      scrollToActive()
    }, 200)

    return () => {
      unsubscribe()
      clearTimeout(timer)
    }
  }, [queue.length])

  return (
    <ScrollViewReader>
      {(proxy) => {
        proxyRef.current = proxy
        return (
          <List navigationTitle="播放列表" navigationBarTitleDisplayMode="inline">
            {queue.length > 0 ? (
              <>

                <HStack
                  key="queue-header-tools"
                  padding={{ horizontal: 16, vertical: 10 }}
                  alignment="center"
                  frame={{ maxWidth: "infinity" }}
                >
                  <VStack alignment="leading" spacing={2}>
                    <Text font="headline" fontWeight="bold">
                      播放队列
                    </Text>
                    <Text font="caption" foregroundStyle="secondaryLabel">
                      共 {queue.length} 首歌曲 · 点击切换播放
                    </Text>
                  </VStack>

                  <Spacer />

                  <HStack spacing={10} alignment="center">

                    {activeIndex >= 0 && (
                      <Button
                        buttonStyle="plain"
                        action={scrollToActive}
                      >
                        <HStack
                          spacing={4}
                          padding={{ horizontal: 10, vertical: 6 }}
                          background="secondarySystemFill"
                          clipShape={{ type: "rect", cornerRadius: 14 }}
                          alignment="center"
                        >
                          <Image systemName="scope" font={12} foregroundStyle={ACCENT} />
                          <Text font="caption2" fontWeight="medium" foregroundStyle={ACCENT}>
                            定位
                          </Text>
                        </HStack>
                      </Button>
                    )}

                  <Button
                    buttonStyle="plain"
                    action={() => {
                      const next = player.togglePlayMode()
                      setPlayMode(next)
                    }}
                  >
                    <VStack
                      frame={{ width: 30, height: 30 }}
                      background="secondarySystemFill"
                      clipShape={{ type: "rect", cornerRadius: 15 }}
                      alignment="center"
                    >
                      <Image
                        systemName={formatPlayModeIcon(playMode)}
                        font={13}
                        foregroundStyle="label"
                      />
                    </VStack>
                  </Button>

                  <Button
                    buttonStyle="plain"
                    action={async () => {
                      const confirm = await Dialog.confirm({
                        title: "清空播放列表",
                        message: "确定要清空当前的播放队列吗？",
                      })
                      if (confirm) {
                        player.clearQueue()
                      }
                    }}
                  >
                    <VStack
                      frame={{ width: 30, height: 30 }}
                      background="secondarySystemFill"
                      clipShape={{ type: "rect", cornerRadius: 15 }}
                      alignment="center"
                    >
                      <Image systemName="trash" font={13} foregroundStyle="#ff453a" />
                    </VStack>
                  </Button>
                </HStack>
              </HStack>

              {queue.map((track, index) => {
                const isCurrent =
                  (currentMusic && track.id === currentMusic.id) || index === activeIndex
                return renderQueueTrackRow({
                  track,
                  index,
                  isCurrent,
                  onPlay: () => void player.playAt(index),
                  onRemove: () => player.removeFromQueue(index),
                })
              })}

              <HStack frame={{ height: 60 }} />
            </>
          ) : (
            <VStack
              padding={32}
              alignment="center"
              spacing={12}
              frame={{ maxWidth: "infinity" }}
              padding={{ vertical: 100 }}
            >
              <Image systemName="list.bullet" font={40} foregroundStyle="secondaryLabel" />
              <Text foregroundStyle="secondaryLabel">暂无播放列表</Text>
              <Text font="caption" foregroundStyle="tertiaryLabel">
                播放歌曲后自动加入队列
              </Text>
            </VStack>
          )}
        </List>
      )}}
    </ScrollViewReader>
  )
}
