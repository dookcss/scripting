import {
  Button,
  Image,
  List,
  ProgressView,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../../core/logging/logger"
import { Track } from "../../../../domain/music/models"
import { libraryService, KugouPlaylist } from "../../../../features/library/library_service"
import { TrackListHeader } from "../../../components/track_list_header"
import { TrackRow } from "../../../components/track_row"
import { ACCENT } from "../../../theme/theme"
import { ErrorRetryView, PlaylistRow } from "./library_widgets"

function renderPlaylistRow(p: {
  key: string
  name: string
  count: number
  icon: string
  tint: string
  destination: JSX.Element
}) {
  return (
    <PlaylistRow
      key={p.key}
      name={p.name}
      count={p.count}
      icon={p.icon}
      tint={p.tint}
      destination={p.destination}
    />
  )
}

export function CloudPlaylistDetail({ playlist }: { playlist: KugouPlaylist }) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const loadTracks = async () => {
    setLoading(true)
    setLoadFailed(false)
    log.info("library", "加载云歌单歌曲:", playlist.name, "listid=", playlist.list_create_listid)
    try {
      const nextTracks = await libraryService.getCloudPlaylistTracks(playlist)
      setTracks(nextTracks)
      log.info("library", "云歌单歌曲加载完成:", playlist.name, nextTracks.length, "首")
    } catch (e) {
      log.error("library", "云歌单歌曲加载失败:", playlist.name, e)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadTracks()
  }, [playlist.list_create_listid])

  if (loading) {
    return (
      <VStack padding={32} alignment="center">
        <ProgressView tint={ACCENT} />
      </VStack>
    )
  }

  if (loadFailed) {
    return <ErrorRetryView onRetry={() => void loadTracks()} />
  }

  return (
    <List navigationTitle={playlist.name} navigationBarTitleDisplayMode="inline">
      <TrackListHeader title={playlist.name} icon="cloud.fill" tracks={tracks} tint={ACCENT} />

      {tracks.length > 0 ? (
        tracks.map((track, idx) => (
          <TrackRow key={`cloud-track-${track.id}-${idx}`} track={track} />
        ))
      ) : (
        <VStack
          padding={32}
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity" }}
          padding={{ vertical: 100 }}
        >
          <Image systemName="music.note.list" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">歌单内暂无歌曲</Text>
        </VStack>
      )}
    </List>
  )
}

export function CloudPlaylistList() {
  const [cloudPlaylists, setCloudPlaylists] = useState<KugouPlaylist[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const load = async () => {
    setLoading(true)
    setLoadFailed(false)
    log.info("library", "加载云歌单列表…")
    try {
      const list = await libraryService.getCloudPlaylists()
      setCloudPlaylists(list)
      log.info("library", "云歌单加载完成:", list.length, "个")
    } catch (e) {
      log.error("library", "云歌单加载失败:", e)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading) {
    return (
      <VStack padding={32} alignment="center" frame={{ maxWidth: "infinity" }}>
        <ProgressView tint={ACCENT} />
      </VStack>
    )
  }

  if (loadFailed) {
    return <ErrorRetryView onRetry={() => void load()} />
  }

  return (
    <List navigationTitle="云歌单" navigationBarTitleDisplayMode="inline">
      {cloudPlaylists.length > 0 ? (
        cloudPlaylists.map((pl) =>
          renderPlaylistRow({
            key: `cloud-pl-${pl.list_create_listid}`,
            name: pl.name,
            count: pl.music_count ?? 0,
            icon: "cloud.fill",
            tint: ACCENT,
            destination: <CloudPlaylistDetail playlist={pl} />,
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
          <Image systemName="cloud" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无云歌单</Text>
          <Text font="caption" foregroundStyle="tertiaryLabel">登录账号后可查看云端歌单</Text>
        </VStack>
      )}
    </List>
  )
}

export function CloudHistoryDetail() {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const load = async () => {
    setLoading(true)
    setLoadFailed(false)
    log.info("library", "加载云播放历史…")
    try {
      const mapped = await libraryService.getCloudHistory()
      setTracks(mapped)
      log.info("library", "云播放历史加载完成:", mapped.length, "首")
    } catch (e) {
      log.error("library", "云播放历史加载失败:", e)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  if (loading) {
    return (
      <VStack padding={32} alignment="center">
        <ProgressView tint={ACCENT} />
      </VStack>
    )
  }

  if (loadFailed) {
    return <ErrorRetryView onRetry={() => void load()} />
  }

  return (
    <List navigationTitle="云播放历史" navigationBarTitleDisplayMode="inline">
      <TrackListHeader title="云播放历史" icon="clock.arrow.circlepath" tracks={tracks} tint="#ff9500" />

      {tracks.length > 0 ? (
        tracks.map((track) => (
          <TrackRow key={`cloud-history-${track.id}`} track={track} />
        ))
      ) : (
        <VStack
          padding={32}
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity" }}
          padding={{ vertical: 100 }}
        >
          <Image systemName="clock.arrow.circlepath" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无云播放历史</Text>
        </VStack>
      )}
    </List>
  )
}
