import {
  Button,
  EnvironmentValuesReader,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ProgressView,
  RoundedRectangle,
  ScrollView,
  ScrollViewReader,
  Spacer,
  Text,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { Color, ScrollViewProxy } from "scripting"
import {
  PlaylistItem,
  PlaylistTagCategory,
  fetchCategoryPlaylists,
  fetchPlaylistTags,
} from "../core/api"
import { setImageLoadsPaused } from "../core/image"
import { PlaylistView } from "./PlaylistView"
import { CoverBox } from "./CoverBox"
import { getRequestFailureMessage, LOGIN_EXPIRED_PROMPT } from "./request-feedback"
import { useRemoteImage } from "./useRemoteImage"
import {
  ACCENT,
  EmptyState,
  PlaylistFavButton,
  alertLikeError,
  mergeUniqueById,
  useLoadMoreOnBottom,
} from "./ui"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "./settings/settings-layout"
import { BorderedCard, StatusPill } from "./settings/SettingsPrimitives"
import { browseBorderColor } from "./browse/BrowsePrimitives"
import {
  FALLBACK_CATEGORY_ID,
  chunkTagsForGrid,
  formatCategoryPlaylistMeta,
  resolveCategorySelection,
  resolveInitialCategoryId,
} from "./browse/category-helpers"

export function PlaylistCategoryView({ initialCategoryId }: { initialCategoryId?: number } = {}) {
  const dismiss = Navigation.useDismiss()
  const [groups, setGroups] = useState<PlaylistTagCategory[]>([])
  const [tagsLoading, setTagsLoading] = useState(true)
  const [activeGroupIndex, setActiveGroupIndex] = useState(0)
  const [showAllPanel, setShowAllPanel] = useState(false)
  const [activeId, setActiveId] = useState<number>(() =>
    initialCategoryId && initialCategoryId > 0 ? initialCategoryId : 0,
  )
  const [categoryToken, setCategoryToken] = useState(0)
  const [items, setItems] = useState<PlaylistItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)

  const tagProxyRef = useRef<ScrollViewProxy | null>(null)
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const generationRef = useRef(0)
  const requestRef = useRef<{
    id: number
    generation: number
    page: number
    busy: boolean
    ready: boolean
    hasMore: boolean
  } | null>(null)

  useEffect(() => {
    return () => {
      setImageLoadsPaused(false)
      if (scrollTimerRef.current !== null) {
        clearTimeout(scrollTimerRef.current)
        scrollTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setTagsLoading(true)
    fetchPlaylistTags()
      .then(list => {
        if (cancelled) return
        setGroups(list)
        const targetId = resolveInitialCategoryId(list, initialCategoryId)
        const resolved = resolveCategorySelection(list, targetId)
        setActiveGroupIndex(resolved.groupIndex)
        if (!initialCategoryId || initialCategoryId <= 0) {
          setActiveId(prev => (prev === 0 ? targetId : prev))
        }
      })
      .catch(() => {

      })
      .finally(() => {
        if (cancelled) return
        setTagsLoading(false)
        setActiveId(prev => prev || FALLBACK_CATEGORY_ID)
      })
    return () => {
      cancelled = true
    }
  }, [initialCategoryId])

  useEffect(() => {
    if (!activeId) return
    const owner = {
      id: activeId,
      generation: ++generationRef.current,
      page: 0,
      busy: true,
      ready: false,
      hasMore: true,
    }
    requestRef.current = owner
    const isCurrent = () =>
      requestRef.current === owner &&
      generationRef.current === owner.generation &&
      activeIdRef.current === owner.id

    setItems([])
    setLoading(true)
    setLoadingMore(false)
    setError(null)
    setLoadMoreError(null)
    setHasMore(true)

    fetchCategoryPlaylists(activeId, 0)
      .then(list => {
        if (!isCurrent()) return
        setItems(mergeUniqueById([], list, item => item.dissid))
        owner.hasMore = list.length > 0
        owner.ready = true
        setHasMore(owner.hasMore)
      })
      .catch(err => {
        if (!isCurrent()) return
        setError(getRequestFailureMessage(err, "分类歌单暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (!isCurrent()) return
        owner.busy = false
        setLoading(false)
      })

    return () => {
      if (requestRef.current === owner) requestRef.current = null
    }
  }, [activeId, categoryToken])

  const loadMore = useCallback(() => {
    const owner = requestRef.current
    if (!owner || owner.busy || !owner.ready || !owner.hasMore || activeIdRef.current !== owner.id) return
    const isCurrent = () =>
      requestRef.current === owner &&
      generationRef.current === owner.generation &&
      activeIdRef.current === owner.id
    const nextPage = owner.page + 1
    owner.busy = true
    setLoadingMore(true)
    setLoadMoreError(null)

    fetchCategoryPlaylists(owner.id, nextPage)
      .then(list => {
        if (!isCurrent()) return
        owner.page = nextPage
        if (!list.length) {
          owner.hasMore = false
          setHasMore(false)
          return
        }
        setItems(prev => (isCurrent() ? mergeUniqueById(prev, list, item => item.dissid) : prev))
      })
      .catch(err => {
        if (isCurrent()) setLoadMoreError(getRequestFailureMessage(err, "更多歌单暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (!isCurrent()) return
        owner.busy = false
        setLoadingMore(false)
      })
  }, [])

  const scrollTagToCenter = useCallback((id: number) => {
    if (!id) return
    if (scrollTimerRef.current !== null) clearTimeout(scrollTimerRef.current)
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null
      withAnimation(() => {
        tagProxyRef.current?.scrollTo(String(id), "center")
      })
    }, 60)
  }, [])

  const selectCategory = useCallback(
    (id: number, groupIdx?: number): void => {
      void Haptics.transient(0.25, 0.3).catch(() => {})
      if (groupIdx !== undefined) setActiveGroupIndex(groupIdx)
      setShowAllPanel(false)
      if (activeIdRef.current === id) {
        scrollTagToCenter(id)
        return
      }
      activeIdRef.current = id
      generationRef.current += 1
      requestRef.current = null
      setActiveId(id)
      setCategoryToken(value => value + 1)
      scrollTagToCenter(id)
    },
    [scrollTagToCenter],
  )

  const selectGroup = useCallback(
    (groupIdx: number): void => {
      const targetGroup = groups[groupIdx]
      if (!targetGroup || !targetGroup.tags.length) return
      void Haptics.transient(0.2, 0.25).catch(() => {})
      setActiveGroupIndex(groupIdx)
      const alreadyInGroup = targetGroup.tags.some(tag => tag.id === activeIdRef.current)
      if (alreadyInGroup) {
        scrollTagToCenter(activeIdRef.current)
        return
      }
      const firstTag = targetGroup.tags[0]
      if (firstTag) selectCategory(firstTag.id, groupIdx)
    },
    [groups, selectCategory, scrollTagToCenter],
  )

  const retryLoad = useCallback(() => {
    void Haptics.transient(0.3, 0.35).catch(() => {})
    setCategoryToken(value => value + 1)
  }, [])

  const resolvedSelection = useMemo(
    () => resolveCategorySelection(groups, activeId),
    [groups, activeId],
  )

  const safeGroupIndex =
    activeGroupIndex >= 0 && activeGroupIndex < groups.length
      ? activeGroupIndex
      : resolvedSelection.groupIndex
  const activeGroup = groups[safeGroupIndex] ?? null

  useEffect(() => {
    if (!showAllPanel && activeGroup && resolvedSelection.tag) {
      scrollTagToCenter(resolvedSelection.tag.id)
    }
  }, [activeGroup?.groupId, resolvedSelection.tag?.id, showAllPanel, scrollTagToCenter])

  const loadMoreMonitor = useLoadMoreOnBottom(
    !showAllPanel && hasMore && !loading && !loadingMore && !error && !loadMoreError,
    loadMore,
  )

  const contentWidth = getSettingsContentWidth()
  const totalTagsCount = useMemo(
    () => groups.reduce((acc, g) => acc + g.tags.length, 0),
    [groups],
  )
  const activeLabel = resolvedSelection.tag
    ? `${resolvedSelection.groupName} · ${resolvedSelection.tag.name}`
    : activeId === FALLBACK_CATEGORY_ID
      ? "语种 · 国语"
      : activeId > 0
        ? "精选分类"
        : "加载中"

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTint = browseBorderColor(isDark)
        const activeChipBg: Color = isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.12)"
        const separatorColor: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack
            alignment="center"
            spacing={0}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" })
              .background("systemBackground")}
          >

            <VStack
              alignment="center"
              spacing={10}
              modifiers={modifiers()
                .padding({ horizontal: 16, top: 16, bottom: 12 })
                .frame({ maxWidth: "infinity", alignment: "center" })}
            >
              <HStack spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
                <VStack
                  alignment="leading"
                  spacing={3}
                  modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                >
                  <HStack spacing={8}>
                    <Text font="title3" bold foregroundStyle="label">
                      歌单分类
                    </Text>
                    <StatusPill
                      text={activeLabel}
                      foreground={ACCENT}
                      pillBackground={activeChipBg}
                    />
                    {loading && items.length === 0 ? (
                      <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("mini")} />
                    ) : null}
                  </HStack>
                  <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                    {showAllPanel
                      ? `共 ${groups.length} 大类 ${totalTagsCount} 个歌单标签，点击即切`
                      : loading
                        ? "正在精选当前分类歌单…"
                        : items.length > 0
                          ? `已载入 ${items.length} 个精选歌单`
                          : "按语种、流派、主题、心情与场景探索"}
                  </Text>
                </VStack>

              <HStack spacing={2} alignment="center">
                {groups.length > 0 ? (
                  <Button
                    action={() => {
                      void Haptics.transient(0.25, 0.3).catch(() => {})
                      withAnimation(() => {
                        setShowAllPanel(prev => !prev)
                      })
                    }}
                    modifiers={modifiers()
                      .buttonStyle("plain")
                      .accessibilityLabel(showAllPanel ? "收起全部分类标签" : "展开全部分类标签")}
                  >
                    <HStack
                      alignment="center"
                      modifiers={modifiers()
                        .frame({ width: 42, height: 42, alignment: "center" })
                        .contentShape("circle")}
                    >
                      <HStack
                        modifiers={modifiers()
                          .frame({ width: 34, height: 34 })
                          .background(showAllPanel ? activeChipBg : "tertiarySystemFill")
                          .clipShape("circle")}
                      >
                        <Image
                          systemName={showAllPanel ? "square.grid.2x2.fill" : "square.grid.2x2"}
                          font="caption"
                          bold
                          foregroundStyle={showAllPanel ? ACCENT : "secondaryLabel"}
                        />
                      </HStack>
                    </HStack>
                  </Button>
                ) : null}

                <Button
                  action={() => dismiss()}
                  modifiers={modifiers()
                    .buttonStyle("plain")
                    .accessibilityLabel("关闭歌单分类")}
                >
                  <HStack
                    alignment="center"
                    modifiers={modifiers()
                      .frame({ width: 42, height: 42, alignment: "center" })
                      .contentShape("circle")}
                  >
                    <HStack
                      modifiers={modifiers()
                        .frame({ width: 34, height: 34 })
                        .background("tertiarySystemFill")
                        .clipShape("circle")}
                    >
                      <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
                    </HStack>
                  </HStack>
                </Button>
              </HStack>
              </HStack>

              {!showAllPanel && groups.length > 0 ? (
                <VStack
                  alignment="center"
                  spacing={8}
                  modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
                >

                  <GroupSegmentRow
                    groups={groups}
                    activeGroupIndex={safeGroupIndex}
                    contentWidth={contentWidth}
                    activeBg={activeChipBg}
                    onSelectGroup={selectGroup}
                  />

                  {activeGroup ? (
                    <ScrollViewReader>
                      {proxy => {
                        tagProxyRef.current = proxy
                        return (
                          <ScrollView
                            axes="horizontal"
                            scrollIndicator="hidden"
                            modifiers={modifiers().frame({ width: contentWidth, height: 34 })}
                          >
                            <HStack spacing={8} alignment="center">
                              {activeGroup.tags.map(tag => (
                                <CategoryTagChip
                                  key={String(tag.id)}
                                  id={tag.id}
                                  name={tag.name}
                                  active={tag.id === activeId}
                                  isDark={isDark}
                                  borderTint={borderTint}
                                  onSelect={id => selectCategory(id, safeGroupIndex)}
                                />
                              ))}
                            </HStack>
                          </ScrollView>
                        )
                      }}
                    </ScrollViewReader>
                  ) : null}
                </VStack>
              ) : !showAllPanel && tagsLoading ? (
                <CategorySelectorSkeleton contentWidth={contentWidth} />
              ) : null}
            </VStack>

            <HStack
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", height: 0.5 })
                .background(separatorColor)}
            />

            {showAllPanel && groups.length > 0 ? (
              <AllCategoriesPanel
                groups={groups}
                activeId={activeId}
                contentWidth={contentWidth}
                isDark={isDark}
                borderTint={borderTint}
                onSelectTag={(id, groupIdx) => selectCategory(id, groupIdx)}
                onClosePanel={() => {
                  withAnimation(() => setShowAllPanel(false))
                }}
              />
            ) : (
              <ScrollView
                axes="vertical"
                modifiers={modifiers()
                  .frame({ maxWidth: "infinity", maxHeight: "infinity" })
                  .onScrollPhaseChange((_oldPhase, newPhase) => {
                    setImageLoadsPaused(newPhase !== "idle")
                  })
                  .onScrollGeometryChange(loadMoreMonitor)}
              >
                <LazyVStack
                  alignment="center"
                  spacing={10}
                  modifiers={modifiers()
                    .frame({ maxWidth: "infinity", alignment: "center" })
                    .padding({ horizontal: 16, top: 12, bottom: 28 })}
                >
                  {loading ? (
                    <CategorySkeletonList borderTint={borderTint} />
                  ) : error === LOGIN_EXPIRED_PROMPT ? (
                    <Text font="subheadline" foregroundStyle="secondaryLabel">{error}</Text>
                  ) : error ? (
                    <CategoryErrorCard
                      message={error}
                      borderTint={borderTint}
                      activeChipBg={activeChipBg}
                      onRetry={retryLoad}
                    />
                  ) : items.length === 0 ? (
                    <VStack
                      alignment="center"
                      modifiers={modifiers()
                        .frame({ width: contentWidth, minHeight: 260, alignment: "center" })}
                    >
                      <EmptyState
                        icon="music.note.list"
                        title="这个分类还没有歌单"
                        message="可以切换上方标签或点右上角展开全部标签"
                      />
                    </VStack>
                  ) : (
                    items.map(item => (
                      <CategoryPlaylistRow
                        key={item.dissid}
                        item={item}
                        borderTint={borderTint}
                      />
                    ))
                  )}

                  {!loading && !error && items.length > 0 ? (
                    <CategoryListFooter
                      hasMore={hasMore}
                      loadingMore={loadingMore}
                      loadMoreError={loadMoreError}
                      totalCount={items.length}
                      contentWidth={contentWidth}
                      onLoadMore={loadMore}
                    />
                  ) : null}
                </LazyVStack>
              </ScrollView>
            )}
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function GroupSegmentRow({
  groups,
  activeGroupIndex,
  contentWidth,
  activeBg,
  onSelectGroup,
}: {
  groups: PlaylistTagCategory[]
  activeGroupIndex: number
  contentWidth: number
  activeBg: Color
  onSelectGroup: (index: number) => void
}) {
  if (groups.length <= 6) {
    const grid = splitColumns(contentWidth, groups.length, 6)
    return (
      <HStack
        spacing={grid.gap}
        modifiers={modifiers().frame({ width: contentWidth, height: 32, alignment: "center" })}
      >
        {groups.map((group, idx) => {
          const active = idx === activeGroupIndex
          return (
            <Button
              key={`group-${group.groupId}-${idx}`}
              action={() => onSelectGroup(idx)}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                alignment="center"
                modifiers={modifiers()
                  .padding({ horizontal: 4, vertical: 6 })
                  .frame({ width: grid.itemWidth, height: 32, alignment: "center" })
                  .background(active ? activeBg : "secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Text
                  font="caption"
                  bold={active}
                  foregroundStyle={active ? ACCENT : "secondaryLabel"}
                  lineLimit={1}
                  minScaleFactor={0.85}
                >
                  {group.groupName}
                </Text>
              </HStack>
            </Button>
          )
        })}
      </HStack>
    )
  }

  return (
    <ScrollView
      axes="horizontal"
      scrollIndicator="hidden"
      modifiers={modifiers().frame({ width: contentWidth, height: 32 })}
    >
      <HStack spacing={6} alignment="center">
        {groups.map((group, idx) => {
          const active = idx === activeGroupIndex
          return (
            <Button
              key={`group-${group.groupId}-${idx}`}
              action={() => onSelectGroup(idx)}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                modifiers={modifiers()
                  .padding({ horizontal: 12, vertical: 6 })
                  .frame({ height: 32, alignment: "center" })
                  .background(active ? activeBg : "secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Text
                  font="caption"
                  bold={active}
                  foregroundStyle={active ? ACCENT : "secondaryLabel"}
                  lineLimit={1}
                  modifiers={modifiers().fixedSize({ horizontal: true, vertical: false })}
                >
                  {group.groupName}
                </Text>
              </HStack>
            </Button>
          )
        })}
      </HStack>
    </ScrollView>
  )
}

function CategoryTagChip({
  id,
  name,
  active,
  isDark,
  borderTint,
  onSelect,
}: {
  id: number
  name: string
  active: boolean
  isDark: boolean
  borderTint: Color
  onSelect: (id: number) => void
}) {
  const surface: Color = active ? ACCENT : "secondarySystemBackground"
  const outerBorder: Color = active
    ? ACCENT
    : isDark
      ? "rgba(255, 255, 255, 0.12)"
      : borderTint

  return (
    <Button action={() => onSelect(id)} modifiers={modifiers().buttonStyle("plain")}>
      <HStack
        modifiers={modifiers()
          .padding(1)
          .background(outerBorder)
          .clipShape("capsule")}
      >
        <HStack
          modifiers={modifiers()
            .padding({ horizontal: 13, vertical: 5 })
            .frame({ height: 30, alignment: "center" })
            .background(surface)
            .clipShape("capsule")
            .contentShape("capsule")}
        >
          <Text
            font="subheadline"
            bold={active}
            foregroundStyle={active ? "white" : "label"}
            lineLimit={1}
            modifiers={modifiers().fixedSize({ horizontal: true, vertical: false })}
          >
            {name}
          </Text>
        </HStack>
      </HStack>
    </Button>
  )
}

function AllCategoriesPanel({
  groups,
  activeId,
  contentWidth,
  isDark,
  borderTint,
  onSelectTag,
  onClosePanel,
}: {
  groups: PlaylistTagCategory[]
  activeId: number
  contentWidth: number
  isDark: boolean
  borderTint: Color
  onSelectTag: (id: number, groupIdx: number) => void
  onClosePanel: () => void
}) {
  const grid = splitColumns(contentWidth, 3, 8)
  const tileBorder: Color = isDark ? "rgba(255, 255, 255, 0.10)" : borderTint

  return (
    <ScrollView
      axes="vertical"
      modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
    >
      <LazyVStack
        alignment="center"
        spacing={18}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "center" })
          .padding({ horizontal: 16, top: 14, bottom: 28 })}
      >
        {groups.map((group, groupIdx) => {
          const rows = chunkTagsForGrid(group.tags, 3)
          return (
            <VStack
              key={`all-group-${group.groupId}-${groupIdx}`}
              alignment="leading"
              spacing={10}
              modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
            >
              <HStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
                <Text font="subheadline" bold foregroundStyle="label">
                  {group.groupName}
                </Text>
                <StatusPill text={`${group.tags.length}`} foreground="secondaryLabel" />
              </HStack>

              <VStack
                alignment="leading"
                spacing={8}
                modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
              >
                {rows.map((pair, rowIdx) => {
                  const missingCount = Math.max(0, 3 - pair.length)
                  return (
                    <HStack
                      key={`all-row-${group.groupId}-${rowIdx}`}
                      spacing={grid.gap}
                      modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
                    >
                      {pair.map(tag => {
                        const active = tag.id === activeId
                        const innerW = Math.max(40, grid.itemWidth - 2)
                        return (
                          <Button
                            key={`all-tag-${tag.id}`}
                            action={() => onSelectTag(tag.id, groupIdx)}
                            modifiers={modifiers().buttonStyle("plain")}
                          >
                            <HStack
                              modifiers={modifiers()
                                .padding(1)
                                .background(active ? ACCENT : tileBorder)
                                .clipShape({ type: "rect", cornerRadius: 11, style: "continuous" })}
                            >
                              <HStack
                                alignment="center"
                                modifiers={modifiers()
                                  .padding({ horizontal: 6, vertical: 6 })
                                  .frame({ width: innerW, height: 38, alignment: "center" })
                                  .background(active ? ACCENT : "secondarySystemBackground")
                                  .clipShape({ type: "rect", cornerRadius: 10, style: "continuous" })
                                  .contentShape({ type: "rect", cornerRadius: 10, style: "continuous" })}
                              >
                                <Text
                                  font="subheadline"
                                  bold={active}
                                  foregroundStyle={active ? "white" : "label"}
                                  lineLimit={1}
                                  minScaleFactor={0.82}
                                >
                                  {tag.name}
                                </Text>
                              </HStack>
                            </HStack>
                          </Button>
                        )
                      })}
                      {Array.from({ length: missingCount }, (_, padIdx) => (
                        <HStack
                          key={`all-pad-${group.groupId}-${rowIdx}-${padIdx}`}
                          modifiers={modifiers().frame({ width: grid.itemWidth, height: 40 })}
                        />
                      ))}
                    </HStack>
                  )
                })}
              </VStack>
            </VStack>
          )
        })}

        <Button action={onClosePanel} modifiers={modifiers().buttonStyle("plain").padding({ top: 4 })}>
          <HStack
            spacing={6}
            modifiers={modifiers()
              .padding({ horizontal: 20, vertical: 10 })
              .background("secondarySystemBackground")
              .clipShape("capsule")
              .contentShape("capsule")}
          >
            <Image systemName="chevron.up" font="caption" bold foregroundStyle="secondaryLabel" />
            <Text font="subheadline" foregroundStyle="secondaryLabel">
              收起全部分类
            </Text>
          </HStack>
        </Button>
      </LazyVStack>
    </ScrollView>
  )
}

function CategorySelectorSkeleton({ contentWidth }: { contentWidth: number }) {
  const groupGrid = splitColumns(contentWidth, 5, 6)
  return (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
    >
      <HStack spacing={groupGrid.gap} modifiers={modifiers().frame({ width: contentWidth, height: 32 })}>
        {Array.from({ length: 5 }, (_, idx) => (
          <HStack
            key={`sk-g-${idx}`}
            modifiers={modifiers()
              .frame({ width: groupGrid.itemWidth, height: 32 })
              .background("secondarySystemBackground")
              .clipShape("capsule")}
          />
        ))}
      </HStack>
      <HStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, height: 34, alignment: "leading" })}>
        {[64, 72, 60, 76, 68].map((w, idx) => (
          <HStack
            key={`sk-t-${idx}`}
            modifiers={modifiers()
              .frame({ width: w, height: 32 })
              .background("secondarySystemBackground")
              .clipShape("capsule")}
          />
        ))}
      </HStack>
    </VStack>
  )
}

function CategorySkeletonList({
  borderTint,
  count = 6,
}: {
  borderTint: Color
  count?: number
}) {
  return (
    <VStack spacing={10} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}>
      {Array.from({ length: count }, (_, idx) => (
        <BorderedCard
          key={`cat-sk-${idx}`}
          borderColor={borderTint}
          surfaceColor="secondarySystemBackground"
          borderWidth={SETTINGS_CARD_BORDER}
          cornerRadius={18}
          contentPadding={10}
          spacing={0}
        >
          <HStack spacing={12} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <HStack
              modifiers={modifiers()
                .frame({ width: 60, height: 60 })
                .background(
                  <RoundedRectangle
                    cornerRadius={12}
                    style="continuous"
                    modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                  />,
                )}
            />
            <VStack alignment="leading" spacing={7} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
              <HStack
                modifiers={modifiers()
                  .frame({ width: 170, height: 14 })
                  .background(
                    <RoundedRectangle
                      cornerRadius={6}
                      modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                    />,
                  )}
              />
              <HStack
                modifiers={modifiers()
                  .frame({ width: 112, height: 11 })
                  .background(
                    <RoundedRectangle
                      cornerRadius={5}
                      modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                    />,
                  )}
              />
            </VStack>
          </HStack>
        </BorderedCard>
      ))}
    </VStack>
  )
}

function CategoryErrorCard({
  message,
  borderTint,
  activeChipBg,
  onRetry,
}: {
  message: string
  borderTint: Color
  activeChipBg: Color
  onRetry: () => void
}) {
  return (
    <BorderedCard
      borderColor={borderTint}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={SETTINGS_CARD_RADIUS}
      contentPadding={20}
      spacing={10}
    >
      <VStack
        alignment="center"
        spacing={8}
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}
      >
        <Image systemName="exclamationmark.triangle.fill" font="title2" foregroundStyle="systemOrange" />
        <Text font="headline" foregroundStyle="label">
          歌单加载失败
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
          {message}
        </Text>
        <Button action={onRetry} modifiers={modifiers().buttonStyle("plain").padding({ top: 4 })}>
          <HStack
            spacing={6}
            modifiers={modifiers()
              .padding({ horizontal: 18, vertical: 8 })
              .background(activeChipBg)
              .clipShape("capsule")
              .contentShape("capsule")}
          >
            <Image systemName="arrow.clockwise" font="caption" bold foregroundStyle={ACCENT} />
            <Text font="subheadline" bold foregroundStyle={ACCENT}>
              重新加载
            </Text>
          </HStack>
        </Button>
      </VStack>
    </BorderedCard>
  )
}

function CategoryListFooter({
  hasMore,
  loadingMore,
  loadMoreError,
  totalCount,
  contentWidth,
  onLoadMore,
}: {
  hasMore: boolean
  loadingMore: boolean
  loadMoreError: string | null
  totalCount: number
  contentWidth: number
  onLoadMore: () => void
}) {
  if (loadingMore) {
    return (
      <HStack
        spacing={8}
        modifiers={modifiers().frame({ width: contentWidth, height: 44, alignment: "center" })}
      >
        <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("small")} />
        <Text font="caption" foregroundStyle="secondaryLabel">
          正在加载更多歌单…
        </Text>
      </HStack>
    )
  }

  if (loadMoreError === LOGIN_EXPIRED_PROMPT) {
    return <Text font="subheadline" foregroundStyle="secondaryLabel">{loadMoreError}</Text>
  }

  if (loadMoreError) {
    return (
      <Button action={onLoadMore} modifiers={modifiers().buttonStyle("plain")}>
        <HStack
          spacing={6}
          modifiers={modifiers()
            .frame({ width: contentWidth, height: 44, alignment: "center" })
            .contentShape("rect")}
        >
          <Image systemName="arrow.clockwise" font="caption" foregroundStyle={ACCENT} />
          <Text font="subheadline" foregroundStyle={ACCENT}>
            加载更多失败，轻点重试
          </Text>
        </HStack>
      </Button>
    )
  }

  if (hasMore) {
    return (
      <Button action={onLoadMore} modifiers={modifiers().buttonStyle("plain")}>
        <HStack
          spacing={6}
          modifiers={modifiers()
            .frame({ width: contentWidth, height: 44, alignment: "center" })
            .contentShape("rect")}
        >
          <Text font="subheadline" foregroundStyle={ACCENT}>
            加载更多歌单
          </Text>
        </HStack>
      </Button>
    )
  }

  return (
    <HStack modifiers={modifiers().frame({ width: contentWidth, height: 36, alignment: "center" })}>
      <Text font="caption2" foregroundStyle="tertiaryLabel">
        {`已显示全部 ${totalCount} 个歌单`}
      </Text>
    </HStack>
  )
}

function CategoryPlaylistRow({
  item,
  borderTint,
}: {
  item: PlaylistItem
  borderTint: Color
}) {
  const cover = useRemoteImage(item.coverUrl)

  function open() {
    Navigation.present({
      element: <PlaylistView dissid={item.dissid} title={item.name} coverUrl={item.coverUrl} />,
      modalPresentationStyle: "pageSheet",
    })
  }

  return (
    <BorderedCard
      borderColor={borderTint}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={18}
      contentPadding={10}
      spacing={0}
    >
      <HStack
        spacing={12}
        alignment="center"
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
      >
        <Button action={open} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            spacing={12}
            alignment="center"
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", alignment: "leading" })
              .contentShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
          >
            <CoverBox
              image={cover}
              size={60}
              cornerRadius={12}
              fallbackSymbol="music.note.list"
              fallbackBackground="tertiarySystemBackground"
            />

            <VStack
              alignment="leading"
              spacing={4}
              modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
            >
              <Text
                font="subheadline"
                bold
                foregroundStyle="label"
                lineLimit={2}
                modifiers={modifiers().fixedSize({ horizontal: false, vertical: true })}
              >
                {item.name}
              </Text>
              <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                {formatCategoryPlaylistMeta(item)}
              </Text>
            </VStack>
          </HStack>
        </Button>

        <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} />
      </HStack>
    </BorderedCard>
  )
}
