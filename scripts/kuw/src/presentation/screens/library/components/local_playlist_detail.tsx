import {
  Button,
  HStack,
  Image,
  List,
  NavigationLink,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../../core/logging/logger"
import { PlaylistLocal, SearchPlaylist, Track } from "../../../../domain/music/models"
import { libraryService } from "../../../../features/library/library_service"
import { TrackListHeader } from "../../../components/track_list_header"
import { TrackRow } from "../../../components/track_row"
import { ACCENT } from "../../../theme/theme"
import { SpecialPlaylistDetail } from "../../search/special_playlist_detail"
import { FavoritePlaylistRow, PlaylistRow } from "./library_widgets"

function renderPlaylistRow(p: {
  key: string
  name: string
  count: number
  icon: string
  tint: string
  showTrash?: boolean
  onDelete?: () => void
  destination: JSX.Element
  cover?: string
}) {
  return (
    <PlaylistRow
      key={p.key}
      name={p.name}
      count={p.count}
      icon={p.icon}
      tint={p.tint}
      showTrash={p.showTrash}
      onDelete={p.onDelete}
      destination={p.destination}
      cover={p.cover}
    />
  )
}

function renderFavoritePlaylistRow(p: {
  key: string
  playlist: SearchPlaylist
  onToggle: () => void
}) {
  return (
    <FavoritePlaylistRow
      key={p.key}
      playlist={p.playlist}
      onToggle={p.onToggle}
    />
  )
}

export function PlaylistDetail({ playlist }: { playlist: PlaylistLocal }) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [cover, setCover] = useState(playlist.cover)

  const loadTracks = () => {
    log.info("library", "加载歌单歌曲:", playlist.name)
    libraryService.getLocalPlaylistTracks(playlist.id).then((list) => {
      setTracks(list)
      log.info("library", "歌单歌曲加载完成:", playlist.name, list.length, "首")
    })
  }

  useEffect(() => {
    loadTracks()
  }, [playlist.id])

  const handleChangeCover = async () => {
    const index = await Dialog.actionSheet({
      title: "歌单图片",
      message: playlist.name,
      actions: [
        { label: "从相册选择" },
        { label: "移除图片", destructive: true },
      ],
    })
    if (index == null) return
    if (index === 1) {
      await libraryService.removePlaylistCover(playlist.id)
      setCover(undefined)
      log.info("library", "歌单封面已移除:", playlist.name)
      return
    }
    try {
      const picked = await Photos.pick({ limit: 1 })
      const image = picked[0] ? await picked[0].uiImage() : null
      if (!image) return
      const path = await libraryService.setPlaylistCover(playlist.id, image)
      if (path) {
        setCover(path)
      } else {
        await Dialog.alert({ title: "提示", message: "图片保存失败，请重试" })
      }
    } catch (e) {
      log.error("library", "设置歌单封面异常:", e)
      await Dialog.alert({ title: "提示", message: "选择图片失败，请重试" })
    }
  }

  return (
    <List navigationTitle={playlist.name} navigationBarTitleDisplayMode="inline">
      <VStack spacing={10} padding={{ vertical: 16, horizontal: 16 }} frame={{ maxWidth: "infinity", alignment: "center" }}>
        {cover ? (
          <Image
            filePath={cover}
            resizable={true}
            scaleToFill={true}
            frame={{ width: 96, height: 96 }}
            clipShape={{ type: "rect", cornerRadius: 12 }}
          />
        ) : (
          <VStack
            frame={{ width: 96, height: 96 }}
            background="tertiarySystemFill"
            clipShape={{ type: "rect", cornerRadius: 12 }}
            alignment="center"
          >
            <Image systemName="music.note.list" font={32} foregroundStyle="secondaryLabel" />
          </VStack>
        )}
        <Button buttonStyle="bordered" tint={ACCENT} action={() => void handleChangeCover()}>
          <Text font="subheadline" fontWeight="medium" foregroundStyle={ACCENT}>
            {cover ? "更换图片" : "设置图片"}
          </Text>
        </Button>
      </VStack>

      <TrackListHeader title={playlist.name} icon="music.note.list" tracks={tracks} />

      {tracks.length > 0 ? (
        tracks.map((track) => (
          <TrackRow key={`playlist-track-${track.id}`} track={track} />
        ))
      ) : (
        <VStack
          padding={32}
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity" }}
          padding={{ vertical: 100 }}
        >
          <Image systemName="plus.circle" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">歌单内暂无歌曲，长按歌曲即可添加</Text>
        </VStack>
      )}
    </List>
  )
}

export function FavoritePlaylistDetail() {
  const [playlists, setPlaylists] = useState<PlaylistLocal[]>([])
  const [favorites, setFavorites] = useState<SearchPlaylist[]>([])

  const reload = () => {
    Promise.all([
      libraryService.getLocalPlaylists(),
      libraryService.getFavoritePlaylistsWithCover(),
    ]).then(([localList, favList]) => {
      setPlaylists(localList)
      setFavorites(favList)
      log.info("library", "歌单页加载: 自建", localList.length, "个, 收藏", favList.length, "个")
    })
  }

  useEffect(() => {
    reload()
  }, [])

  const handleCreatePlaylist = async () => {
    const name = await Dialog.prompt({
      title: "新建歌单",
      message: "请输入歌单名称",
      placeholder: "新建歌单",
    })
    if (name && name.trim()) {
      await libraryService.createPlaylist(name.trim())
      reload()
    }
  }

  const handleDeletePlaylist = async (pl: PlaylistLocal) => {
    const confirm = await Dialog.confirm({
      title: "删除歌单",
      message: `确定要删除歌单「${pl.name}」吗？`,
    })
    if (confirm) {
      await libraryService.deletePlaylist(pl.id)
      reload()
    }
  }

  const handleToggleFavorite = async (playlist: SearchPlaylist) => {
    await libraryService.removeFavoritePlaylist(playlist.specialid)
    setFavorites((prev) => prev.filter((p) => p.specialid !== playlist.specialid))
  }

  const sectionTitle = (title: string) => (
    <Text
      font="subheadline"
      fontWeight="medium"
      foregroundStyle="secondaryLabel"
      padding={{ horizontal: 16, vertical: 8 }}
    >
      {title}
    </Text>
  )

  return (
    <List
      navigationTitle="收藏的歌单"
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        topBarTrailing: [
          <Button key="new" buttonStyle="plain" action={() => void handleCreatePlaylist()}>
            <HStack spacing={4}>
              <Image systemName="plus.circle.fill" font={16} foregroundStyle={ACCENT} />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>新建歌单</Text>
            </HStack>
          </Button>,
        ],
      }}
    >
      {playlists.length > 0 ? (
        <>
          {sectionTitle("我的歌单")}
          {playlists.map((pl) =>
            renderPlaylistRow({
              key: `pl-row-${pl.id}`,
              name: pl.name,
              count: pl.musicCount,
              icon: "music.note.list",
              tint: "secondaryLabel",
              cover: pl.cover,
              showTrash: true,
              onDelete: () => void handleDeletePlaylist(pl),
              destination: <PlaylistDetail playlist={pl} />,
            })
          )}
        </>
      ) : null}

      {favorites.length > 0 ? (
        <>
          {sectionTitle("收藏的歌单")}
          {favorites.map((pl) => (
            <NavigationLink
              key={`fav-pl-${pl.specialid}`}
              destination={<SpecialPlaylistDetail playlist={pl} />}
            >
              {renderFavoritePlaylistRow({
                key: `fav-row-${pl.specialid}`,
                playlist: pl,
                onToggle: () => void handleToggleFavorite(pl),
              })}
            </NavigationLink>
          ))}
        </>
      ) : null}

      {playlists.length === 0 && favorites.length === 0 ? (
        <VStack
          padding={32}
          alignment="center"
          spacing={12}
          frame={{ maxWidth: "infinity" }}
          padding={{ vertical: 100 }}
        >
          <Image systemName="heart" font={40} foregroundStyle="secondaryLabel" />
          <Text foregroundStyle="secondaryLabel">暂无歌单</Text>
          <Text font="caption" foregroundStyle="tertiaryLabel">点击右上角新建歌单，或在搜索歌单详情页点爱心收藏</Text>
        </VStack>
      ) : null}
    </List>
  )
}
