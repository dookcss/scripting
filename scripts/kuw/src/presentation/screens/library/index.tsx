import {
  ScrollView,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../core/logging/logger"
import { formatBytes } from "../../../core/utils/format"
import { libraryService } from "../../../features/library/library_service"
import { screenNavigation } from "../../components/screen_navigation"
import { ACCENT } from "../../theme/theme"
import { CacheListDetail } from "./components/cache_list_detail"
import { CloudHistoryDetail, CloudPlaylistList } from "./components/cloud_playlist_detail"
import { QuickCategoryCard } from "./components/library_widgets"
import { FavoritePlaylistDetail } from "./components/local_playlist_detail"
import { QueueDetail } from "./components/queue_detail"
import { TrackListDetail } from "./components/track_list_detail"

export function LibraryView({ onExit }: { onExit?: () => void }) {
  const navProps = screenNavigation("资料库", onExit)

  const [counts, setCounts] = useState({
    favorites: 0,
    recent: 0,
    downloaded: 0,
    cacheCount: 0,
    cacheBytes: 0,
  })

  const loadCounts = async () => {
    try {
      const [favorites, recent, downloaded, cacheSummary] = await Promise.all([
        libraryService.getFavorites(),
        libraryService.getRecentTracks(),
        libraryService.getDownloaded(),
        libraryService.getCacheSummary(),
      ])
      setCounts({
        favorites: favorites.length,
        recent: recent.length,
        downloaded: downloaded.length,
        cacheCount: cacheSummary.count,
        cacheBytes: cacheSummary.bytes,
      })
    } catch (e) {

      log.error("library", "入口计数加载失败:", e)
    }
  }

  useEffect(() => {
    void loadCounts()
  }, [])

  return (
    <ScrollView {...navProps} onAppear={() => void loadCounts()} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack spacing={20} padding={{ horizontal: 16, vertical: 8, bottom: 20 }}>

        <VStack spacing={10}>
          <QuickCategoryCard
            title="我喜欢的"
            icon="heart.fill"
            tint="#ff2d55"
            count={counts.favorites}
            destination={
              <TrackListDetail title="我喜欢的" fetchFn={() => libraryService.getFavorites()} icon="heart.fill" tint="#ff2d55" />
            }
          />
          <QuickCategoryCard
            title="播放列表"
            icon="list.bullet"
            tint={ACCENT}
            destination={<QueueDetail />}
          />
          <QuickCategoryCard
            title="收藏的歌单"
            icon="heart.circle.fill"
            tint="#ff2d55"
            destination={<FavoritePlaylistDetail />}
          />
          <QuickCategoryCard
            title="云歌单"
            icon="cloud.fill"
            tint={ACCENT}
            destination={<CloudPlaylistList />}
          />
          <QuickCategoryCard
            title="最近播放"
            icon="clock.fill"
            tint="#ff9500"
            count={counts.recent}
            destination={
              <TrackListDetail title="最近播放" fetchFn={() => libraryService.getRecentTracks()} icon="clock.fill" tint="#ff9500" />
            }
          />
          <QuickCategoryCard
            title="云播放历史"
            icon="clock.arrow.circlepath"
            tint="#ff9500"
            destination={<CloudHistoryDetail />}
          />
          <QuickCategoryCard
            title="已下载音乐"
            icon="arrow.down.circle.fill"
            tint="#34c759"
            count={counts.downloaded}
            destination={
              <TrackListDetail title="已下载音乐" fetchFn={() => libraryService.getDownloaded()} icon="arrow.down.circle.fill" tint="#34c759" removable />
            }
          />
          <QuickCategoryCard
            title="在线缓存"
            icon="icloud.and.arrow.down"
            tint="#ffbe50"
            count={counts.cacheCount}
            suffix={formatBytes(counts.cacheBytes)}
            destination={<CacheListDetail />}
          />
        </VStack>
      </VStack>
    </ScrollView>
  )
}

export default LibraryView
