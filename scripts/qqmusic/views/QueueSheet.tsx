import {
  Button,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ScrollView,
  Spacer,
  Text,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useState,
} from "scripting"
import { SongItem } from "../core/api"
import { isDisliked, subscribeDislike } from "../core/dislike"
import { musicPlayer } from "../core/player-manager"
import { ACCENT, EmptyState, SongRowOrdinal } from "./ui"

function isSameQueue(
  prev: { songs: SongItem[]; index: number },
  next: { songs: SongItem[]; index: number },
): boolean {
  if (prev.index !== next.index || prev.songs.length !== next.songs.length) return false
  const len = prev.songs.length
  if (len === 0) return true
  return prev.songs[0]?.mid === next.songs[0]?.mid && prev.songs[len - 1]?.mid === next.songs[len - 1]?.mid
}

export function QueueSheet() {
  const dismiss = Navigation.useDismiss()
  const [queue, setQueue] = useState(() => musicPlayer.getQueue())
  const [, setDislikeRev] = useState(0)

  useEffect(() => {
    const offPlayer = musicPlayer.subscribe(() => {
      const next = musicPlayer.getQueue()
      setQueue(prev => (isSameQueue(prev, next) ? prev : next))
    })
    const offDislike = subscribeDislike(() => {
      setDislikeRev(v => v + 1)
    })
    return () => {
      offPlayer()
      offDislike()
    }
  }, [])

  const selectIndex = useCallback((rowIndex: number) => {
    musicPlayer.playAt(rowIndex)
    dismiss()
  }, [])

  const { songs, index } = queue

  return (
    <VStack
      spacing={0}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" })
        .background("systemBackground")}
    >
      <HStack
        spacing={8}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity" })
          .padding({ horizontal: 16, top: 16, bottom: 10 })}
      >
        <Text font="title3" bold foregroundStyle="label">
          播放列表
        </Text>
        <Text font="caption" foregroundStyle="tertiaryLabel">
          {songs.length > 0 ? `${index + 1} / ${songs.length}` : ""}
        </Text>
        <HStack modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "trailing" })}>
          <Button action={() => dismiss()} modifiers={modifiers().buttonStyle("plain")}>
            <HStack
              accessibilityLabel="关闭播放列表"
              modifiers={modifiers()
                .frame({ width: 44, height: 44 })
                .contentShape("circle")}
            >
              <Image systemName="xmark" font="body" bold foregroundStyle="secondaryLabel" />
            </HStack>
          </Button>
        </HStack>
      </HStack>

      {songs.length === 0 ? (
        <VStack modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
          <Spacer />
          <EmptyState icon="music.note.list" title="播放列表是空的" message="从任意列表点一首歌就会生成播放队列" />
          <Spacer />
        </VStack>
      ) : (
        <ScrollView axes="vertical" modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>

          <LazyVStack spacing={2} modifiers={modifiers().padding({ horizontal: 12, bottom: 24 })}>
            {songs.map((song, rowIndex) => (
              <QueueRow
                key={`${song.mid}-${rowIndex}`}
                song={song}
                index={rowIndex}
                active={rowIndex === index}
                disliked={isDisliked(song.songId)}
                onSelectIndex={selectIndex}
              />
            ))}
          </LazyVStack>
        </ScrollView>
      )}
    </VStack>
  )
}

function QueueRow({
  song,
  index,
  active,
  disliked,
  onSelectIndex,
}: {
  song: SongItem
  index: number
  active: boolean
  disliked: boolean
  onSelectIndex: (index: number) => void
}) {
  return (
    <Button action={() => onSelectIndex(index)} modifiers={modifiers().buttonStyle("plain")}>
      <HStack
        spacing={10}
        accessibilityLabel={`${active ? "正在播放 " : ""}${disliked ? "已标记不喜欢 " : ""}${song.name} ${song.singer}`}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .padding({ horizontal: 8, vertical: 9 })
          .contentShape({ type: "rect", cornerRadius: 10, style: "continuous" })}
      >
        <SongRowOrdinal ordinal={index + 1} font="caption" playState={active ? "playing" : null} />

        <VStack
          alignment="leading"
          spacing={2}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <Text
            font="subheadline"
            foregroundStyle={active ? ACCENT : disliked ? "secondaryLabel" : "label"}
            lineLimit={1}
          >
            {song.name}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {song.singer}
          </Text>
        </VStack>

        {disliked ? (
          <Image systemName="heart.slash.fill" font="caption" foregroundStyle="systemOrange" />
        ) : null}
      </HStack>
    </Button>
  )
}
