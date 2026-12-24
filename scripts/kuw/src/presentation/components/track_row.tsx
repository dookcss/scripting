import { Button, HStack, Image, Spacer, Text, VStack, ZStack } from "scripting"
import { Track } from "../../domain/music/models"
import { libraryService } from "../../features/library/library_service"
import { downloadService } from "../../features/download/download_service"
import { player } from "../../features/player/player"
import { log } from "../../core/logging/logger"
import { ACCENT } from "../theme/theme"
import { useState, useEffect } from "scripting"

export function TrackRow({
  track,
  onPlay,
  showCover = true,
  onDelete,
}: {
  track: Track
  onPlay?: () => void
  showCover?: boolean

  onDelete?: () => void
}) {
  const [isFav, setIsFav] = useState(track.isFavorite)
  const [dlState, setDlState] = useState<"none" | "downloading" | "done" | "error">(
    track.isDownloaded ? "done" : "none"
  )

  useEffect(() => {
    setIsFav(track.isFavorite)
  }, [track.id, track.isFavorite])

  useEffect(() => {

    const unsubscribe = downloadService.on((tasks) => {
      const task = tasks.get(track.id)
      if (task) {
        setDlState(task.state === "done" ? "done" : task.state === "error" ? "error" : "downloading")
        if (task.state === "done") {
          track.isDownloaded = true
        }
      }
    })
    return unsubscribe
  }, [track.id])

  const placeholder = (
    <Image
      systemName="music.note"
      frame={{ width: 44, height: 44 }}
      foregroundStyle="secondaryLabel"
      background="secondarySystemFill"
      clipShape={{ type: "rect", cornerRadius: 6 }}
    />
  )

  const handlePlay = () => {
    if (onPlay) {
      onPlay()
    } else {
      void player.play(track)
    }
  }

  const handleFavoriteToggle = async () => {
    const next = await libraryService.toggleFavoriteFor(track)
    setIsFav(next)
    track.isFavorite = next
  }

  const handleDownload = () => {
    void downloadService.download(track)
  }

  const handleAddToPlaylist = async () => {
    try {
      const playlists = await libraryService.getLocalPlaylists()
      if (playlists.length === 0) {
        await Dialog.alert({
          title: "提示",
          message: "暂无歌单，请先在「收藏的歌单」页点击右上角新建歌单",
        })
        return
      }
      const index = await Dialog.actionSheet({
        title: `添加到歌单`,
        message: track.title,
        actions: playlists.map((pl) => ({ label: `${pl.name}（${pl.musicCount} 首）` })),
      })
      if (index == null) return
      const target = playlists[index]
      await libraryService.addToPlaylist(target.id, track)
      log.info("track_row", "已添加到歌单:", target.name, "<-", track.title)
      await Dialog.alert({
        title: "已添加",
        message: `已将《${track.title}》添加到「${target.name}」`,
      })
    } catch (e) {
      log.error("track_row", "添加到歌单失败:", e)
      await Dialog.alert({ title: "提示", message: "添加到歌单失败，请重试" })
    }
  }

  return (

    <ZStack alignment="leading">
      <HStack spacing={12} padding={{ vertical: 8, horizontal: 16 }}>
        {showCover ? (
          track.coverUrl ? (
            <Image
              imageUrl={track.coverUrl}
              resizable={true}
              scaleToFill={true}
              frame={{ width: 44, height: 44 }}
              clipShape={{ type: "rect", cornerRadius: 6 }}
              placeholder={placeholder}
            />
          ) : (
            placeholder
          )
        ) : null}

        <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Text lineLimit={1} font="body" fontWeight="medium" foregroundStyle="label">
            {track.title}
          </Text>
          <Text lineLimit={1} font="subheadline" foregroundStyle="secondaryLabel">
            {track.artist}
          </Text>
        </VStack>

        <Spacer />

        <HStack spacing={16}>
          <Image
            systemName={isFav ? "heart.fill" : "heart"}
            foregroundStyle={isFav ? "#ff3b30" : "secondaryLabel"}
          />

          {onDelete ? (
            <Image systemName="trash" foregroundStyle="secondaryLabel" />
          ) : (
            <Image
              systemName={
                dlState === "done"
                  ? "checkmark.circle.fill"
                  : dlState === "downloading"
                    ? "hourglass"
                    : dlState === "error"
                      ? "exclamationmark.circle"
                      : "arrow.down.circle"
              }
              foregroundStyle={
                dlState === "done"
                  ? "#34c759"
                  : dlState === "downloading"
                    ? ACCENT
                    : dlState === "error"
                      ? "#ff3b30"
                      : "secondaryLabel"
              }
            />
          )}

          <Image systemName="play.fill" foregroundStyle={ACCENT} />
        </HStack>
      </HStack>

      <HStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        contentShape="rect"
        onTapGesture={handlePlay}
        onLongPressGesture={() => void handleAddToPlaylist()}
      >
        <Spacer />
        <HStack spacing={16} padding={{ horizontal: 16 }}>
          <Button buttonStyle="borderless" action={handleFavoriteToggle}>
            <Image
              systemName={isFav ? "heart.fill" : "heart"}
              foregroundStyle={isFav ? "#ff3b30" : "secondaryLabel"}
            />
          </Button>

          {onDelete ? (
            <Button buttonStyle="borderless" action={onDelete}>
              <Image systemName="trash" foregroundStyle="secondaryLabel" />
            </Button>
          ) : (
            <Button buttonStyle="borderless" action={handleDownload}>
              <Image
                systemName={
                  dlState === "done"
                    ? "checkmark.circle.fill"
                    : dlState === "downloading"
                      ? "hourglass"
                      : dlState === "error"
                        ? "exclamationmark.circle"
                        : "arrow.down.circle"
                }
                foregroundStyle={
                  dlState === "done"
                    ? "#34c759"
                    : dlState === "downloading"
                      ? ACCENT
                      : dlState === "error"
                        ? "#ff3b30"
                        : "secondaryLabel"
                }
              />
            </Button>
          )}

          <Button
            buttonStyle="borderless"
            action={() => {
              void player.play(track)
            }}
          >
            <Image systemName="play.fill" foregroundStyle={ACCENT} />
          </Button>
        </HStack>
      </HStack>
    </ZStack>
  )
}
