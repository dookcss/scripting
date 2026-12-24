import {
  Button,
  HStack,
  Image,
  List,
  NavigationLink,
  Spacer,
  Text,
  TextField,
  VStack,
  useColorScheme,
  useObservable,
  useEffect,
  useState,
} from "scripting"
import { log } from "../../../core/logging/logger"
import { formatCount } from "../../../core/utils/format"
import { Session } from "../../../domain/account/session"
import { Track, SearchPlaylist, normalizeImageUrl } from "../../../domain/music/models"
import { player } from "../../../features/player/player"
import { searchService, MixedSinger, SearchSuggestion } from "../../../features/search/search_service"
import { ErrorView } from "../../components/error_view"
import { LoadingView } from "../../components/loading_view"
import { screenNavigation } from "../../components/screen_navigation"
import { TrackRow } from "../../components/track_row"
import { ACCENT } from "../../theme/theme"
import { SingerView } from "../artist"
import { SpecialPlaylistDetail } from "./special_playlist_detail"

let hotKeywordsCache: string[] | null = null

export function SearchView({
  onExit,
  session,
}: {
  onExit?: () => void
  session: Session | null
}) {
  const scheme = useColorScheme()
  const dark = scheme === "dark"
  const navProps = screenNavigation("搜索", onExit)

  const keyword = useObservable("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [singers, setSingers] = useState<MixedSinger[]>([])
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [hotKeywords, setHotKeywords] = useState<string[]>(hotKeywordsCache ?? [])
  const [searchTab, setSearchTab] = useState<"songs" | "playlists" | "artists">("songs")
  const [playlists, setPlaylists] = useState<SearchPlaylist[]>([])
  const [selectedPlaylist, setSelectedPlaylist] = useState<SearchPlaylist | null>(null)

  const loadHistory = () => {
    searchService.getHistory().then(setHistory)
  }

  useEffect(() => {
    loadHistory()
  }, [])

  useEffect(() => {
    if (hotKeywordsCache) return
    let cancelled = false
    void searchService.hotKeywords().then((list) => {
      if (cancelled || list.length === 0) return
      hotKeywordsCache = list
      setHotKeywords(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!keyword.value.trim() || hasSearched) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(() => {
      void searchService.suggest(keyword.value).then((list) => {
        if (keyword.value.trim()) setSuggestions(list)
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [keyword.value, hasSearched])

  const handleSearch = async (query = keyword.value.trim()) => {
    if (!query) return
    keyword.setValue(query)
    setLoading(true)
    setError(null)
    setSuggestions([])
    try {
      log.info("search", "混合搜索:", query)
      const [result, playlistResults] = await Promise.all([
        searchService.searchMixed(query, session),
        searchService.searchPlaylists(query, session),
      ])
      loadHistory()
      setSingers(result?.singers ?? [])
      setTracks(result?.candidates?.map((c) => ({
        id: `kugou:${c.id.toLowerCase()}`,
        hash: c.id.toUpperCase(),
        albumAudioId: c.albumAudioId ?? "0",
        title: c.song,
        artist: c.singer,
        album: c.album || "未知专辑",
        duration: Math.round((c.duration || 0) / 1000),
        isDownloaded: false,
        addedAt: Date.now(),
        playCount: 0,
        isFavorite: false,
        provider: "kugou" as const,
        coverUrl: normalizeImageUrl(c.coverUrl?.replace("{size}", "400")),
      })) ?? [])
      setPlaylists(playlistResults)
      setHasSearched(true)
      log.info("search", "搜索结果: 歌手=", result?.singers?.length ?? 0, "歌曲=", result?.candidates?.length ?? 0, "歌单=", playlistResults.length)
    } catch (e) {
      log.error("search", "搜索异常:", e)
      setError("搜索失败，请稍后重试")
    } finally {
      setLoading(false)
    }
  }

  const handleClear = () => {
    keyword.setValue("")
    setTracks([])
    setSingers([])
    setPlaylists([])
    setSuggestions([])
    setError(null)
    setHasSearched(false)
    setSearchTab("songs")
  }

  const handleClearHistory = async () => {
    const ok = await Dialog.confirm({
      title: "清空搜索历史",
      message: "将删除全部搜索历史，无法恢复。",
    })
    if (!ok) return
    await searchService.clearHistory()
    loadHistory()
  }

  const handleRemoveHistory = (term: string) => {
    void searchService.removeHistory(term).then(() => loadHistory())
  }

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      void player.playTracks(tracks, 0)
    }
  }

  const showSuggestions = !hasSearched && keyword.value.trim().length > 0

  return (
    <List
      {...navProps}
      navigationDestination={{
        isPresented: selectedPlaylist !== null,
        onChanged: (p) => {
          if (!p) setSelectedPlaylist(null)
        },
        content: selectedPlaylist ? (
          <SpecialPlaylistDetail playlist={selectedPlaylist} />
        ) : (
          <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
        ),
      }}
    >

      <VStack spacing={0} padding={{ bottom: 110 }} frame={{ maxWidth: "infinity" }}>

        <VStack
          spacing={10}
          padding={{ horizontal: 16, top: 8, bottom: 10 }}
          frame={{ maxWidth: "infinity" }}
        >
        <HStack
          spacing={10}
          padding={{ horizontal: 14, vertical: 11 }}
          background={dark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)"}
          clipShape={{ type: "rect", cornerRadius: 14 }}
          frame={{ maxWidth: "infinity" }}
        >
          <Image systemName="magnifyingglass" font={16} foregroundStyle="tertiaryLabel" />
          <TextField
            title=""
            prompt="搜索歌曲、歌手、歌单"
            value={keyword.value}
            onChanged={(v: string) => {
              keyword.setValue(v)
              setHasSearched(false)
              setError(null)
            }}
            onSubmit={() => void handleSearch()}
            font="body"
            frame={{ maxWidth: "infinity" }}
          />
          {keyword.value ? (
            <Button
              buttonStyle="plain"
              padding={{ horizontal: 4, vertical: 10 }}
              action={handleClear}
            >
              <Image systemName="xmark.circle.fill" font={17} foregroundStyle="tertiaryLabel" />
            </Button>
          ) : null}
        </HStack>

        {hasSearched ? (
          <HStack spacing={8} padding={{ top: 2 }}>
            <Button
              buttonStyle="plain"
              action={() => setSearchTab("songs")}
              padding={{ horizontal: 14, vertical: 6 }}
              background={
                searchTab === "songs"
                  ? dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.85)"
                  : dark ? "rgba(255,255,255,0.08)" : "rgba(118,118,128,0.12)"
              }
              clipShape={{ type: "capsule", style: "continuous" }}
            >
              <Text
                font="subheadline"
                fontWeight={searchTab === "songs" ? "semibold" : "regular"}
                foregroundStyle={searchTab === "songs" ? "white" : "secondaryLabel"}
              >
                单曲
              </Text>
            </Button>
            <Button
              buttonStyle="plain"
              action={() => setSearchTab("playlists")}
              padding={{ horizontal: 14, vertical: 6 }}
              background={
                searchTab === "playlists"
                  ? dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.85)"
                  : dark ? "rgba(255,255,255,0.08)" : "rgba(118,118,128,0.12)"
              }
              clipShape={{ type: "capsule", style: "continuous" }}
            >
              <Text
                font="subheadline"
                fontWeight={searchTab === "playlists" ? "semibold" : "regular"}
                foregroundStyle={searchTab === "playlists" ? "white" : "secondaryLabel"}
              >
                歌单
              </Text>
            </Button>
            {singers.length > 0 ? (
              <Button
                buttonStyle="plain"
                action={() => setSearchTab("artists")}
                padding={{ horizontal: 14, vertical: 6 }}
                background={
                  searchTab === "artists"
                    ? dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.85)"
                    : dark ? "rgba(255,255,255,0.08)" : "rgba(118,118,128,0.12)"
                }
                clipShape={{ type: "capsule", style: "continuous" }}
              >
                <Text
                  font="subheadline"
                  fontWeight={searchTab === "artists" ? "semibold" : "regular"}
                  foregroundStyle={searchTab === "artists" ? "white" : "secondaryLabel"}
                >
                  艺人
                </Text>
              </Button>
            ) : null}
            <Spacer />
          </HStack>
        ) : null}
      </VStack>

      {loading ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Spacer />
          <LoadingView />
          <Spacer />
        </VStack>
      ) : error ? (
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Spacer />
          <ErrorView message={error} onRetry={() => void handleSearch()} />
          <Spacer />
        </VStack>
      ) : hasSearched ? (
        searchTab === "artists" ? (
          <VStack spacing={0} padding={{ top: 6 }}>
            {singers.length > 0 ? (
              singers.map((singer) => (
                <NavigationLink
                  key={`singer-${singer.singerId}`}
                  destination={
                    <SingerView
                      singerId={singer.singerId}
                      singerName={singer.name}
                      session={session}
                    />
                  }
                >
                  <SingerCard singer={singer} />
                </NavigationLink>
              ))
            ) : (
              <EmptyView icon="person.crop.circle" message={`未找到「${keyword.value}」相关艺人`} />
            )}
          </VStack>
        ) : searchTab === "playlists" ? (
          <VStack spacing={0}>
            {playlists.length > 0 ? (
              <>
                <Text
                  font="subheadline"
                  fontWeight="medium"
                  foregroundStyle="secondaryLabel"
                  padding={{ horizontal: 16, vertical: 8 }}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  找到 {playlists.length} 个歌单
                </Text>
                {playlists.map((pl) => (
                  <HStack
                    key={`pl-${pl.specialid}`}
                    contentShape="rect"
                    onTapGesture={() => setSelectedPlaylist(pl)}
                  >
                    <PlaylistCard playlist={pl} />
                  </HStack>
                ))}
              </>
            ) : (
              <EmptyView icon="music.note.list" message={`未找到「${keyword.value}」相关歌单`} />
            )}
          </VStack>
        ) : (
          <VStack spacing={0}>
            {tracks.length > 0 ? (
              <VStack spacing={0} padding={{ top: 2 }}>
                <HStack
                  padding={{ horizontal: 16, top: 6, bottom: 8 }}
                  frame={{ maxWidth: "infinity" }}
                >
                  <Text font="subheadline" fontWeight="medium" foregroundStyle="secondaryLabel">
                    找到 {tracks.length} 首单曲
                  </Text>
                  <Spacer />
                  <Button buttonStyle="plain" padding={{ horizontal: 4, vertical: 2 }} action={handlePlayAll}>
                    <HStack spacing={4}>
                      <Image systemName="play.fill" font={11} foregroundStyle={ACCENT} />
                      <Text font="subheadline" fontWeight="semibold" foregroundStyle={ACCENT}>全部播放</Text>
                    </HStack>
                  </Button>
                </HStack>
                {tracks.map((track) => (
                  <TrackRow key={`search-${track.id}`} track={track} />
                ))}
              </VStack>
            ) : (
              <EmptyView icon="music.note" message={`未找到「${keyword.value}」相关单曲`} />
            )}
          </VStack>
        )
      ) : showSuggestions ? (
        <VStack spacing={0} padding={{ bottom: 110 }}>
          {suggestions.length > 0 ? (
            <VStack spacing={6} padding={{ top: 8, bottom: 8 }}>
              <HStack spacing={5} padding={{ horizontal: 16 }}>
                <Image systemName="person.crop.circle" font={12} foregroundStyle={ACCENT} />
                <Text
                  font="footnote"
                  fontWeight="semibold"
                  foregroundStyle="secondaryLabel"
                >
                  相关艺人
                </Text>
                <Spacer />
              </HStack>
              {suggestions.map((s) =>
                s.singerId ? (
                  <NavigationLink
                    key={`suggest-${s.singerId}`}
                    destination={
                      <SingerView
                        singerId={s.singerId}
                        singerName={s.title}
                        session={session}
                      />
                    }
                  >
                    <SuggestionCard suggestion={s} />
                  </NavigationLink>
                ) : null
              )}
            </VStack>
          ) : null}
          <Button
            buttonStyle="plain"
            padding={{ vertical: 10, horizontal: 16 }}
            action={() => void handleSearch()}
          >
            <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
              <Image systemName="magnifyingglass" font={14} foregroundStyle={ACCENT} />
              <Text font="body" foregroundStyle={ACCENT}>搜索「{keyword.value}」</Text>
              <Spacer />
            </HStack>
          </Button>
        </VStack>
      ) : (
        <VStack spacing={20} padding={{ top: 8 }}>
          {history.length > 0 ? (
            <VStack spacing={0} padding={{ horizontal: 16 }}>
              <HStack padding={{ vertical: 10 }} frame={{ maxWidth: "infinity" }}>
                <Text font="headline" fontWeight="bold">搜索历史</Text>
                <Spacer />
                <Button
                  buttonStyle="plain"
                  padding={{ horizontal: 8, vertical: 10 }}
                  action={() => void handleClearHistory()}
                >
                  <Text font="subheadline" foregroundStyle="secondaryLabel">清除</Text>
                </Button>
              </HStack>
              <VStack spacing={10} padding={{ top: 2, bottom: 8 }}>
                {chipsRows(history, (term, idx) =>
                  keywordChip({
                    term,
                    dark,
                    onTap: () => void handleSearch(term),
                    onRemove: () => handleRemoveHistory(term),
                  }),
                )}
              </VStack>
            </VStack>
          ) : null}
          {hotKeywords.length > 0 ? (
            <VStack spacing={0} padding={{ horizontal: 16 }}>
              <HStack spacing={6} padding={{ vertical: 10 }} frame={{ maxWidth: "infinity" }}>
                <Image systemName="flame.fill" font={14} foregroundStyle={ACCENT} />
                <Text font="headline" fontWeight="bold">热门搜索</Text>
                <Spacer />
              </HStack>
              <VStack spacing={10} padding={{ top: 2, bottom: 8 }}>
                {chipsRows(hotKeywords, (term) =>
                  keywordChip({
                    term,
                    dark,
                    onTap: () => void handleSearch(term),
                  }),
                )}
              </VStack>
            </VStack>
          ) : null}
          {history.length === 0 && hotKeywords.length === 0 ? (
            <VStack alignment="center" spacing={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
              <Spacer />
              <VStack
                frame={{ width: 88, height: 88 }}
                background="tertiarySystemFill"
                clipShape={{ type: "rect", cornerRadius: 44 }}
                alignment="center"
              >
                <Image systemName="magnifyingglass" font={36} foregroundStyle="tertiaryLabel" />
              </VStack>
              <VStack alignment="center" spacing={6}>
                <Text font="title3" fontWeight="semibold">搜索你喜欢的音乐</Text>
                <Text font="subheadline" foregroundStyle="secondaryLabel">歌手、歌曲名、歌单</Text>
              </VStack>
              <Spacer />
            </VStack>
          ) : null}
        </VStack>
      )}
      </VStack>
    </List>
  )
}

function SingerCard({ singer }: { singer: MixedSinger }) {
  const stats = [
    singer.songcount ? `${formatCount(singer.songcount)}首单曲` : null,
    singer.albumcount ? `${formatCount(singer.albumcount)}张专辑` : null,
    singer.fans ? `${formatCount(singer.fans)}粉丝` : null,
  ].filter(Boolean).join(" · ")

  return (
    <HStack
      spacing={14}
      padding={{ vertical: 10, horizontal: 16 }}
      frame={{ maxWidth: "infinity" }}
      alignment="center"
    >
      <Avatar url={normalizeImageUrl(singer.imgurl?.replace("{size}", "200"))} size={58} />
      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="title3" fontWeight="bold" lineLimit={1}>{singer.name}</Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>{stats || "歌手"}</Text>
      </VStack>
    </HStack>
  )
}

function SuggestionCard({ suggestion }: { suggestion: SearchSuggestion }) {
  const stats = [
    suggestion.songcount ? `${formatCount(suggestion.songcount)}首单曲` : null,
    suggestion.albumcount ? `${formatCount(suggestion.albumcount)}张专辑` : null,
  ].filter(Boolean).join(" · ") || "歌手"

  return (
    <HStack
      spacing={14}
      padding={{ vertical: 10, horizontal: 16 }}
      frame={{ maxWidth: "infinity" }}
      alignment="center"
    >
      <Avatar url={normalizeImageUrl(suggestion.imgurl?.replace("{size}", "200"))} size={58} />
      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="title3" fontWeight="bold" lineLimit={1}>{suggestion.title}</Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>{stats}</Text>
      </VStack>
    </HStack>
  )
}

function PlaylistCard({ playlist }: { playlist: SearchPlaylist }) {
  const stats = `${playlist.songCount}首${playlist.nickname ? ` · 创建者 ${playlist.nickname}` : ""}${
    playlist.totalPlayCount && Number(playlist.totalPlayCount) > 0
      ? ` · ${formatCount(playlist.totalPlayCount)}次播放`
      : ""
  }`

  return (
    <HStack
      spacing={12}
      padding={{ vertical: 8, horizontal: 16 }}
      frame={{ maxWidth: "infinity" }}
    >
      {playlist.img ? (
        <Image
          imageUrl={playlist.img}
          resizable={true}
          scaleToFill={true}
          frame={{ width: 52, height: 52 }}
          clipShape={{ type: "rect", cornerRadius: 6 }}
        />
      ) : (
        <VStack
          frame={{ width: 52, height: 52 }}
          background="tertiarySystemFill"
          clipShape={{ type: "rect", cornerRadius: 6 }}
          alignment="center"
        >
          <Image systemName="music.note.list" font={20} foregroundStyle="secondaryLabel" />
        </VStack>
      )}
      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="body" fontWeight="semibold" lineLimit={1}>{playlist.name}</Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{stats}</Text>
      </VStack>
    </HStack>
  )
}

function chipsRows(items: string[], renderChip: (term: string, idx: number) => any) {
  const rows: string[][] = []
  for (let i = 0; i < items.length; i += 3) rows.push(items.slice(i, i + 3))
  return rows.map((row, ri) => (
    <HStack key={`chips-row-${ri}`} spacing={10} frame={{ maxWidth: "infinity" }}>
      {row.map((term, ci) => renderChip(term, ri * 3 + ci))}
    </HStack>
  ))
}

function keywordChip(p: {
  term: string
  dark: boolean
  onTap: () => void
  onRemove?: () => void
}) {
  return (
    <HStack
      spacing={5}
      padding={{ leading: 12, trailing: 8, vertical: 8 }}
      frame={{ maxWidth: "infinity" }}
      background={p.dark ? "rgba(255,255,255,0.08)" : "rgba(118,118,128,0.12)"}
      clipShape={{ type: "capsule", style: "continuous" }}
      contentShape="rect"
      onTapGesture={p.onTap}
    >
      <Text
        font="subheadline"
        lineLimit={1}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        {p.term}
      </Text>
      {p.onRemove ? (
        <HStack
          frame={{ width: 20, height: 20 }}
          alignment="center"
          contentShape="rect"
          onTapGesture={p.onRemove}
        >
          <Image
            systemName="xmark"
            font={10}
            fontWeight="semibold"
            foregroundStyle="tertiaryLabel"
          />
        </HStack>
      ) : null}
    </HStack>
  )
}

function Avatar({ url, size }: { url?: string; size: number }) {
  if (url) {
    return (
      <Image
        imageUrl={url}
        resizable={true}
        scaleToFill={true}
        frame={{ width: size, height: size }}
        clipShape={{ type: "rect", cornerRadius: size / 2 }}
        placeholder={
          <VStack
            frame={{ width: size, height: size }}
            background="tertiarySystemFill"
            clipShape={{ type: "rect", cornerRadius: size / 2 }}
            alignment="center"
          >
            <Image systemName="person.fill" font={size * 0.4} foregroundStyle="secondaryLabel" />
          </VStack>
        }
      />
    )
  }

  return (
    <VStack
      frame={{ width: size, height: size }}
      background="tertiarySystemFill"
      clipShape={{ type: "rect", cornerRadius: size / 2 }}
      alignment="center"
    >
      <Image systemName="person.fill" font={size * 0.4} foregroundStyle="secondaryLabel" />
    </VStack>
  )
}

function EmptyView({ icon, message }: { icon: string; message: string }) {
  return (
    <VStack alignment="center" spacing={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Spacer />
      <VStack
        frame={{ width: 72, height: 72 }}
        background="tertiarySystemFill"
        clipShape={{ type: "rect", cornerRadius: 36 }}
        alignment="center"
      >
        <Image systemName={icon} font={28} foregroundStyle="tertiaryLabel" />
      </VStack>
      <Text font="subheadline" foregroundStyle="secondaryLabel">{message}</Text>
      <Spacer />
    </VStack>
  )
}
