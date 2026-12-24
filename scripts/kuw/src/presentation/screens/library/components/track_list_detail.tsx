import {
  Button,
  Color,
  Image,
  List,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../../core/logging/logger"
import { Track } from "../../../../domain/music/models"
import { downloadService } from "../../../../features/download/download_service"
import { TrackListHeader } from "../../../components/track_list_header"
import { TrackRow } from "../../../components/track_row"
import { ACCENT } from "../../../theme/theme"

function renderTrackRow(p: {
  key: string
  track: Track
  onDelete?: () => void
}) {
  return <TrackRow key={p.key} track={p.track} onDelete={p.onDelete} />
}

export function TrackListDetail({
  title,
  fetchFn,
  icon,
  tint = ACCENT,
  removable = false,
}: {
  title: string
  fetchFn: () => Promise<Track[]>
  icon: string
  tint?: Color

  removable?: boolean
}) {
  const [tracks, setTracks] = useState<Track[]>([])

  const reload = () => {
    log.info("library", "加载列表:", title)
    fetchFn()
      .then((list) => {
        setTracks(list)
        log.info("library", "列表加载完成:", title, list.length, "首")
      })
      .catch((e) => log.error("library", "列表加载失败:", title, e))
  }

  useEffect(() => {
    reload()
  }, [])

  const handleDelete = async (track: Track) => {
    const ok = await Dialog.confirm({
      title: "删除下载",
      message: `删除《${track.title}》的下载文件？`,
    })
    if (ok) {
      await downloadService.remove(track.id)
      setTracks((prev) => prev.filter((t) => t.id !== track.id))
    }
  }

  return (
    <List navigationTitle={title} navigationBarTitleDisplayMode="inline">
      <TrackListHeader title={title} icon={icon} tracks={tracks} tint={tint} />

      {tracks.length > 0 ? (
        tracks.map((track) =>
          renderTrackRow({
            key: `list-detail-${track.id}`,
            track,
            onDelete: removable ? () => void handleDelete(track) : undefined,
          })
        )
      ) : (
        <VStack
          padding={32}
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity" }}
          padding={{ vertical: 100 }}
        >
          <Image systemName={icon} font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无歌曲</Text>
        </VStack>
      )}
    </List>
  )
}
