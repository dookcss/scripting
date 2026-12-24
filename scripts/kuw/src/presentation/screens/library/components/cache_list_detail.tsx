import {
  Button,
  Image,
  List,
  ProgressView,
  Text,
  VStack,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { log } from "../../../../core/logging/logger"
import { formatBytes } from "../../../../core/utils/format"
import { Track } from "../../../../domain/music/models"
import { libraryService } from "../../../../features/library/library_service"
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

export function CacheListDetail() {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [totalBytes, setTotalBytes] = useState(0)

  const cachePathsRef = useRef<Record<string, { path: string; size: number }>>({})

  const loadCaches = async () => {
    setLoading(true)
    log.info("library", "加载在线缓存列表")
    try {
      const data = await libraryService.getCacheTracks()
      cachePathsRef.current = data.paths
      setTracks(data.tracks)
      setTotalBytes(data.totalBytes)
      log.info("library", "在线缓存加载完成:", data.tracks.length, "首", data.totalBytes, "字节")
    } catch (e) {
      log.error("library", "在线缓存加载失败:", e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadCaches()
  }, [])

  const handleDeleteCache = async (track: Track) => {
    const entry = cachePathsRef.current[track.id]
    if (!entry) return
    const ok = await Dialog.confirm({
      title: "删除缓存",
      message: `删除《${track.title}》的播放缓存？`,
    })
    if (ok) {
      await libraryService.removeCacheByPath(entry.path)
      delete cachePathsRef.current[track.id]
      setTracks((prev) => prev.filter((t) => t.id !== track.id))
      setTotalBytes((prev) => Math.max(0, prev - entry.size))
    }
  }

  const handleClearCache = async () => {
    const confirm = await Dialog.confirm({
      title: "清除在线缓存",
      message: "将删除全部播放缓存，不会影响已下载音乐。",
    })
    if (confirm) {
      await libraryService.clearOnlinePlaybackCache()
      setTracks([])
      setTotalBytes(0)
    }
  }

  return (
    <List
      navigationTitle="在线缓存"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        topBarTrailing: [
          <Button key="clear" buttonStyle="plain" action={() => void handleClearCache()}>
            <Text font="subheadline" foregroundStyle="#ff6e6e">清空</Text>
          </Button>,
        ],
      }}
    >
      {loading ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }} padding={40}>
          <ProgressView tint={ACCENT} />
        </VStack>
      ) : tracks.length > 0 ? (
        <>
          <TrackListHeader
            title={`在线缓存 · ${tracks.length} 首`}
            icon="icloud.and.arrow.down"
            tracks={tracks}
            tint="#ffbe50"
          />
          {tracks.map((track) =>
            renderTrackRow({
              key: `cache-${track.id}`,
              track,
              onDelete: () => void handleDeleteCache(track),
            })
          )}
          <Text font="caption" foregroundStyle="tertiaryLabel" padding={16}>
            共 {tracks.length} 首 · {formatBytes(totalBytes)} · 播放过的歌曲自动缓存，上限 5GB
          </Text>
        </>
      ) : (
        <VStack padding={32} alignment="center" spacing={12} frame={{ maxWidth: "infinity" }}>
          <Image systemName="icloud.and.arrow.down" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无缓存歌曲</Text>
          <Text font="caption" foregroundStyle="tertiaryLabel">播放歌曲后自动缓存，断网可听</Text>
        </VStack>
      )}
    </List>
  )
}
