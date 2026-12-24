import {
  EnvironmentValuesReader,
  ScrollView,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { VirtualNode } from "scripting"
import {
  AlbumItem,
  SingerItem,
  SongItem,
  SonglistItem,
  searchAlbums,
  searchSingers,
  searchSonglists,
  searchSongs,
} from "../core/api"
import { CookieJar } from "../core/cookie"
import { setImageLoadsPaused } from "../core/image"
import { musicPlayer } from "../core/player-manager"
import { useIsHomeMode, useViewVisible } from "./ViewActivity"
import { SETTINGS_PAGE_H_PADDING, getSettingsContentWidth } from "./settings/settings-layout"
import { usePlaybackMarker } from "./ui"
import { BrowseRequestNotice } from "./browse/BrowsePrimitives"
import { getRequestFailureMessage, isLoginExpiredError, LOGIN_EXPIRED_PROMPT } from "./request-feedback"
import {
  EMPTY_SEARCH_RESULTS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_SUGGESTION_TERMS,
  SearchResults,
  SearchViewTab,
  getSearchSuggestions,
  loadSearchHistory,
  pushSearchHistory,
  removeSearchHistoryItem,
  saveSearchHistory,
} from "./search/search-helpers"
import { SearchDiscoverySection } from "./search/SearchDiscoverySection"
import {
  SearchErrorCard,
  SearchSkeletonView,
  SearchTopHeader,
} from "./search/SearchPrimitives"
import { SearchResultsSection, SearchTabBar } from "./search/SearchResultsSection"

export function DarkSearchView({ trailingAction }: { trailingAction?: VirtualNode } = {}) {
  const visible = useViewVisible()
  const inHome = useIsHomeMode()
  const playback = usePlaybackMarker()

  const [keyword, setKeyword] = useState("")
  const [activeTab, setActiveTab] = useState<SearchViewTab>("all")
  const [results, setResults] = useState<SearchResults>(EMPTY_SEARCH_RESULTS)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)
  const [searchTriggerToken, setSearchTriggerToken] = useState(0)

  const [history, setHistory] = useState<string[]>(() => loadSearchHistory())

  const completedKeywordRef = useRef("")
  const generationRef = useRef(0)
  const immediateSearchRef = useRef(false)
  const resultsSongRef = useRef(results.song)
  resultsSongRef.current = results.song

  useEffect(() => {
    return () => setImageLoadsPaused(false)
  }, [])

  const commitHistory = useCallback((word: string) => {
    setHistory(prev => {
      const next = pushSearchHistory(prev, word)
      saveSearchHistory(next)
      return next
    })
  }, [])

  useEffect(() => {
    const trimmed = keyword.trim()
    if (!trimmed) {
      generationRef.current += 1
      completedKeywordRef.current = ""
      immediateSearchRef.current = false
      setResults(EMPTY_SEARCH_RESULTS)
      setError(null)
      setSearched(false)
      setLoading(false)
      setActiveTab("all")
      return
    }

    if (!visible) {
      setLoading(false)
      return
    }

    const forceImmediate = immediateSearchRef.current
    immediateSearchRef.current = false
    if (!forceImmediate && completedKeywordRef.current === trimmed && !error) {
      setLoading(false)
      return
    }

    let cancelled = false
    const generation = ++generationRef.current
    const delayMs = forceImmediate ? 0 : SEARCH_DEBOUNCE_MS

    const timer = setTimeout(async () => {
      if (cancelled || generationRef.current !== generation) return
      const jar = CookieJar.load()
      const isCurrent = () => !cancelled && generationRef.current === generation && jar.isCurrentSession()
      setLoading(true)
      setError(null)

      try {
        let failedCount = 0
        let requestError: unknown = null
        const trackError = (error: unknown) => {
          failedCount += 1
          if (!requestError || isLoginExpiredError(error)) requestError = error
        }

        const [song, singer, album, songlist] = await Promise.all([
          searchSongs(trimmed, 1, 50, jar).catch(err => {
            trackError(err)
            return [] as SongItem[]
          }),
          searchSingers(trimmed, 1, 30, jar).catch(err => {
            trackError(err)
            return [] as SingerItem[]
          }),
          searchAlbums(trimmed, 1, 30, jar).catch(err => {
            trackError(err)
            return [] as AlbumItem[]
          }),
          searchSonglists(trimmed, 1, 30, jar).catch(err => {
            trackError(err)
            return [] as SonglistItem[]
          }),
        ])

        if (!isCurrent()) return
        if (failedCount === 4) {
          throw requestError
        }

        completedKeywordRef.current = trimmed
        setResults({ song, singer, album, songlist })
        setSearched(true)
        if (song.length + singer.length + album.length + songlist.length > 0) {
          commitHistory(trimmed)
        }
      } catch (err) {
        if (!isCurrent()) return
        completedKeywordRef.current = ""
        setError(getRequestFailureMessage(err, "请稍后再试。"))
      } finally {
        if (isCurrent()) setLoading(false)
      }
    }, delayMs)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [keyword, visible, searchTriggerToken, commitHistory])

  const handleSelectQuery = useCallback((word: string) => {
    const clean = word.trim()
    if (!clean) return
    void Haptics.transient(0.3, 0.35).catch(() => {})
    completedKeywordRef.current = ""
    immediateSearchRef.current = true
    setError(null)
    setActiveTab("all")
    setKeyword(clean)
    setSearchTriggerToken(v => v + 1)
  }, [])

  const handleSubmitKeyword = useCallback(() => {
    const clean = keyword.trim()
    if (!clean) return
    completedKeywordRef.current = ""
    immediateSearchRef.current = true
    setError(null)
    setSearchTriggerToken(v => v + 1)
  }, [keyword])

  const handleClearKeyword = useCallback(() => {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    setKeyword("")
  }, [])

  const handleRemoveHistory = useCallback((word: string) => {
    void Haptics.transient(0.25, 0.3).catch(() => {})
    setHistory(prev => {
      const next = removeSearchHistoryItem(prev, word)
      saveSearchHistory(next)
      return next
    })
  }, [])

  const handleClearHistory = useCallback(() => {
    void Haptics.transient(0.35, 0.4).catch(() => {})
    setHistory([])
    saveSearchHistory([])
  }, [])

  const handlePlaySong = useCallback((_song: SongItem, index: number) => {
    const trimmed = keyword.trim()
    if (trimmed) commitHistory(trimmed)
    void musicPlayer.playQueue(resultsSongRef.current, index)
  }, [keyword, commitHistory])

  const handlePlayAllSongs = useCallback(() => {
    if (!resultsSongRef.current.length) return
    void Haptics.transient(0.5, 0.45).catch(() => {})
    const trimmed = keyword.trim()
    if (trimmed) commitHistory(trimmed)
    void musicPlayer.playQueue(resultsSongRef.current, 0, { skipDisliked: true })
  }, [keyword, commitHistory])

  const suggestions = useMemo(() => getSearchSuggestions(history), [history])

  const handleLuckyPick = useCallback(() => {
    const pool = suggestions.length > 0 ? suggestions : SEARCH_SUGGESTION_TERMS
    const term = pool[Math.floor(Math.random() * pool.length)]
    if (term) handleSelectQuery(term)
  }, [suggestions, handleSelectQuery])

  const contentWidth = getSettingsContentWidth()
  const playingMid = playback?.mid ?? ""
  const isPlaybackPlaying = playback?.playing ?? false
  const hasQuery = keyword.trim().length > 0

  const tabBarVisible = hasQuery && searched && !loading && !error

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"

        return (
          <ScrollView
            axes="vertical"
            scrollDismissesKeyboard="interactively"
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity" })
              .background("systemBackground")
              .onScrollPhaseChange((_oldPhase, newPhase) => {
                setImageLoadsPaused(newPhase !== "idle")
              })}
          >
            <VStack
              alignment="center"
              spacing={18}
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", alignment: "center" })
                .padding({
                  horizontal: SETTINGS_PAGE_H_PADDING,
                  top: 8,
                  bottom: inHome ? 156 : 36,
                })}
            >

              <SearchTopHeader
                keyword={keyword}
                searching={loading}
                isDark={isDark}
                onChangeKeyword={setKeyword}
                onSubmitKeyword={handleSubmitKeyword}
                onClearKeyword={handleClearKeyword}
                onLuckyPick={handleLuckyPick}
                trailingAction={trailingAction}
              />

              {tabBarVisible ? (
                <SearchTabBar
                  activeTab={activeTab}
                  results={results}
                  isDark={isDark}
                  onSelectTab={setActiveTab}
                />
              ) : null}

              {!hasQuery && !loading ? (
                <SearchDiscoverySection
                  history={history}
                  suggestions={suggestions}
                  isDark={isDark}
                  onSelectQuery={handleSelectQuery}
                  onRemoveHistory={handleRemoveHistory}
                  onClearHistory={handleClearHistory}
                />
              ) : null}

              {loading ? <SearchSkeletonView /> : null}

              {!loading && error === LOGIN_EXPIRED_PROMPT ? (
                <BrowseRequestNotice failure="expired" />
              ) : !loading && error ? (
                <VStack
                  alignment="center"
                  modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
                >
                  <SearchErrorCard
                    message={error}
                    isDark={isDark}
                    onRetry={handleSubmitKeyword}
                  />
                </VStack>
              ) : null}

              {hasQuery && !loading && !error && searched ? (
                <SearchResultsSection
                  keyword={keyword.trim()}
                  activeTab={activeTab}
                  results={results}
                  playingMid={playingMid}
                  isPlaybackPlaying={isPlaybackPlaying}
                  isDark={isDark}
                  onSelectTab={setActiveTab}
                  onPlaySong={handlePlaySong}
                  onPlayAllSongs={handlePlayAllSongs}
                  onSelectSuggestion={handleSelectQuery}
                />
              ) : null}
            </VStack>
          </ScrollView>
        )
      }}
    </EnvironmentValuesReader>
  )
}
