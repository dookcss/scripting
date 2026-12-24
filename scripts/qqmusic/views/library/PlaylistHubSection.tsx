import {
  Button,
  Circle,
  HStack,
  Image,
  LazyVStack,
  RoundedRectangle,
  Spacer,
  Text,
  TextField,
  VStack,
  ZStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { PlaylistItem } from "../../core/api"
import { CoverBox } from "../CoverBox"
import {
  ACCENT,
  EmptyState,
  PlaylistFavButton,
  alertLikeError,
} from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "../settings/settings-layout"
import { BorderedCard, StatusPill } from "../settings/SettingsPrimitives"
import {
  PLAYLIST_SCOPE_TABS,
  PLAYLIST_SORT_OPTIONS,
  PlaylistScopeFilter,
  PlaylistSortOrder,
  PlaylistViewMode,
  countScopeTotals,
  formatCompactNumber,
  formatPlaylistSubtitle,
} from "./library-helpers"
import {
  LibrarySectionHeader,
  libraryBorderColor,
  openPlaylistSheet,
} from "./LibraryPrimitives"

export function PlaylistHubSection({
  allPlaylists,
  visiblePlaylists,
  scope,
  viewMode,
  sortOrder,
  query,
  isDark,
  onSelectScope,
  onToggleViewMode,
  onCycleSortOrder,
  onChangeQuery,
}: {
  allPlaylists: PlaylistItem[]
  visiblePlaylists: PlaylistItem[]
  scope: PlaylistScopeFilter
  viewMode: PlaylistViewMode
  sortOrder: PlaylistSortOrder
  query: string
  isDark: boolean
  onSelectScope: (scope: PlaylistScopeFilter) => void
  onToggleViewMode: () => void
  onCycleSortOrder: () => void
  onChangeQuery: (value: string) => void
}) {
  const contentWidth = getSettingsContentWidth()
  const scopeCounts = countScopeTotals(allPlaylists)
  const scopeGrid = splitColumns(contentWidth, PLAYLIST_SCOPE_TABS.length, 8)
  const cardGrid = splitColumns(contentWidth, 2, 10)
  const sortMeta = PLAYLIST_SORT_OPTIONS.find(opt => opt.key === sortOrder) ?? PLAYLIST_SORT_OPTIONS[0]
  const borderTint = libraryBorderColor(isDark)
  const activeChipBg: Color = isDark ? "rgba(255, 59, 48, 0.22)" : "rgba(255, 59, 48, 0.12)"

  const countForScope = (key: PlaylistScopeFilter): number => {
    if (key === "mine") return scopeCounts.mine
    if (key === "collected") return scopeCounts.collected
    return scopeCounts.all
  }

  const rows: PlaylistItem[][] = []
  if (viewMode === "grid") {
    for (let i = 0; i < visiblePlaylists.length; i += 2) {
      rows.push(visiblePlaylists.slice(i, i + 2))
    }
  }

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >

      <LibrarySectionHeader
        icon="square.stack.fill"
        title="歌单馆藏"
        count={allPlaylists.length}
        trailing={
          <HStack spacing={8}>
            <Button
              action={onCycleSortOrder}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                spacing={4}
                modifiers={modifiers()
                  .padding({ horizontal: 9, vertical: 5 })
                  .background("secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Image systemName={sortMeta.icon} font="caption2" foregroundStyle="secondaryLabel" />
                <Text font="caption2" bold foregroundStyle="secondaryLabel" lineLimit={1}>
                  {sortMeta.label}
                </Text>
              </HStack>
            </Button>

            <Button
              action={onToggleViewMode}
              modifiers={modifiers()
                .buttonStyle("plain")
                .accessibilityLabel(viewMode === "grid" ? "切换列表视图" : "切换网格视图")}
            >
              <HStack
                modifiers={modifiers()
                  .frame({ width: 30, height: 28 })
                  .background("secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Image
                  systemName={viewMode === "grid" ? "list.bullet" : "square.grid.2x2"}
                  font="caption"
                  bold
                  foregroundStyle="label"
                />
              </HStack>
            </Button>
          </HStack>
        }
      />

      <HStack
        spacing={scopeGrid.gap}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        {PLAYLIST_SCOPE_TABS.map(tab => {
          const active = scope === tab.key
          const count = countForScope(tab.key)
          return (
            <Button
              key={tab.key}
              action={() => onSelectScope(tab.key)}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                alignment="center"
                spacing={4}
                modifiers={modifiers()
                  .padding({ horizontal: 6, vertical: 7 })
                  .frame({ width: scopeGrid.itemWidth, height: 34, alignment: "center" })
                  .background(active ? activeChipBg : "secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Text
                  font="caption"
                  bold={active}
                  monospacedDigit
                  foregroundStyle={active ? ACCENT : "secondaryLabel"}
                  lineLimit={1}
                >
                  {`${tab.label} ${count}`}
                </Text>
              </HStack>
            </Button>
          )
        })}
      </HStack>

      {allPlaylists.length > 3 || query.length > 0 ? (
        <VStack
          spacing={0}
          modifiers={modifiers()
            .padding(1)
            .background(borderTint)
            .clipShape({ type: "rect", cornerRadius: 13, style: "continuous" })}
        >
          <HStack
            spacing={8}
            modifiers={modifiers()
              .padding({ horizontal: 12, vertical: 8 })
              .frame({ width: Math.max(120, contentWidth - 2), alignment: "leading" })
              .background("secondarySystemBackground")
              .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
          >
            <Image systemName="magnifyingglass" font="subheadline" foregroundStyle="secondaryLabel" />
            <TextField
              title="筛选歌单"
              value={query}
              onChanged={onChangeQuery}
              prompt="按歌单名或创建者筛选"
              autocorrectionDisabled={true}
              textInputAutocapitalization="never"
              submitLabel="search"
            />
            {query ? (
              <Button action={() => onChangeQuery("")} modifiers={modifiers().buttonStyle("plain")}>
                <Image systemName="xmark.circle.fill" font="subheadline" foregroundStyle="tertiaryLabel" />
              </Button>
            ) : null}
          </HStack>
        </VStack>
      ) : null}

      {allPlaylists.length === 0 ? (
        <BorderedCard
          borderColor={borderTint}
          surfaceColor="secondarySystemBackground"
          contentPadding={20}
          spacing={8}
        >
          <EmptyState
            icon="music.note.list"
            title="还没有其他歌单"
            message="在浏览页或搜索页创建、收藏歌单后会同步出现在这里"
          />
        </BorderedCard>
      ) : visiblePlaylists.length === 0 ? (
        <BorderedCard
          borderColor={borderTint}
          surfaceColor="secondarySystemBackground"
          contentPadding={18}
          spacing={10}
        >
          <VStack
            alignment="center"
            spacing={8}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}
          >
            <Image systemName="line.3.horizontal.decrease.circle" font="title2" foregroundStyle="tertiaryLabel" />
            <Text font="headline" foregroundStyle="secondaryLabel">
              没有符合条件的歌单
            </Text>
            <Text font="caption" foregroundStyle="tertiaryLabel">
              可以清除搜索关键词或切回「全部」分类
            </Text>
            {(query || scope !== "all") ? (
              <Button
                action={() => {
                  onChangeQuery("")
                  onSelectScope("all")
                }}
                modifiers={modifiers().buttonStyle("plain").padding({ top: 4 })}
              >
                <StatusPill text="重置筛选" foreground={ACCENT} pillBackground={activeChipBg} />
              </Button>
            ) : null}
          </VStack>
        </BorderedCard>
      ) : viewMode === "list" ? (
        <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
          {visiblePlaylists.map(item => (
            <PlaylistHubListRow key={item.dissid} item={item} isDark={isDark} />
          ))}
        </LazyVStack>
      ) : (
        <LazyVStack spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
          {rows.map((pair, rowIdx) => (
            <HStack
              key={`row-${pair[0]?.dissid ?? rowIdx}`}
              spacing={cardGrid.gap}
              alignment="top"
              modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
            >
              {pair.map(item => (
                <PlaylistHubGridCard
                  key={item.dissid}
                  item={item}
                  cardWidth={cardGrid.itemWidth}
                  isDark={isDark}
                />
              ))}
              {pair.length === 1 ? (
                <HStack modifiers={modifiers().frame({ width: cardGrid.itemWidth })} />
              ) : null}
            </HStack>
          ))}
        </LazyVStack>
      )}
    </VStack>
  )
}

function PlaylistHubListRow({
  item,
  isDark,
}: {
  item: PlaylistItem
  isDark: boolean
}) {
  const cover = useRemoteImage(item.coverUrl)

  return (
    <BorderedCard
      borderColor={libraryBorderColor(isDark)}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={18}
      contentPadding={10}
      spacing={0}
    >
      <HStack spacing={12} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>

        <HStack
          spacing={12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape({ type: "rect", cornerRadius: 12, style: "continuous" })
            .onTapGesture(() => openPlaylistSheet(item))}
        >
          <CoverBox
            image={cover}
            size={58}
            cornerRadius={12}
            fallbackSymbol="music.note.list"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={4}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <HStack spacing={6} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
              <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
                {item.name}
              </Text>
              <HStack
                modifiers={modifiers()
                  .padding({ horizontal: 6, vertical: 2 })
                  .background(
                    item.isMine
                      ? (isDark ? "rgba(10, 132, 255, 0.22)" : "rgba(0, 122, 255, 0.12)")
                      : (isDark ? "rgba(255, 159, 10, 0.20)" : "rgba(255, 149, 0, 0.12)"),
                  )
                  .clipShape("capsule")
                  .layoutPriority(1)}
              >
                <Text
                  font="caption2"
                  bold
                  foregroundStyle={item.isMine ? "systemBlue" : "systemOrange"}
                  lineLimit={1}
                >
                  {item.isMine ? "自建" : "收藏"}
                </Text>
              </HStack>
            </HStack>

            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {formatPlaylistSubtitle(item)}
            </Text>
          </VStack>
        </HStack>

        {item.isMine ? (
          <Button
            action={() => openPlaylistSheet(item)}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack modifiers={modifiers().frame({ width: 28, height: 28 }).contentShape("circle")}>
              <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
            </HStack>
          </Button>
        ) : (
          <PlaylistFavButton
            dissid={item.dissid}
            onError={alertLikeError}
            initialFav={true}
          />
        )}
      </HStack>
    </BorderedCard>
  )
}

function PlaylistHubGridCard({
  item,
  cardWidth,
  isDark,
}: {
  item: PlaylistItem
  cardWidth: number
  isDark: boolean
}) {
  const cover = useRemoteImage(item.coverUrl)
  const innerWidth = Math.max(100, cardWidth - SETTINGS_CARD_BORDER * 2)
  const coverSize = Math.max(84, innerWidth - 16)
  const plays = formatCompactNumber(item.listenCount)

  return (
    <VStack
      alignment="center"
      spacing={0}
      modifiers={modifiers()
        .padding(SETTINGS_CARD_BORDER)
        .background(libraryBorderColor(isDark))
        .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })}
    >
      <VStack
        alignment="leading"
        spacing={8}
        modifiers={modifiers()
          .padding(8)
          .frame({ width: innerWidth, alignment: "topLeading" })
          .background("secondarySystemBackground")
          .clipShape({
            type: "rect",
            cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
            style: "continuous",
          })}
      >
        <ZStack
          alignment="bottomTrailing"
          modifiers={modifiers().frame({ width: coverSize, height: coverSize })}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: coverSize, height: coverSize })
              .contentShape({ type: "rect", cornerRadius: 14, style: "continuous" })
              .onTapGesture(() => openPlaylistSheet(item))}
          >
            <CoverBox
              image={cover}
              size={coverSize}
              cornerRadius={14}
              fallbackSymbol="music.note.list"
              fallbackBackground="tertiarySystemBackground"
            />
          </HStack>

          <HStack
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" })
              .padding(6)}
          >
            <HStack
              modifiers={modifiers()
                .padding({ horizontal: 7, vertical: 3 })
                .background(
                  <RoundedRectangle
                    cornerRadius={8}
                    style="continuous"
                    modifiers={modifiers().foregroundStyle("rgba(0, 0, 0, 0.56)")}
                  />,
                )}
            >
              <Text font="caption2" bold foregroundStyle="white" lineLimit={1}>
                {item.isMine ? "自建" : "收藏"}
              </Text>
            </HStack>
          </HStack>

          {!item.isMine ? (
            <HStack modifiers={modifiers().padding(6)}>
              <HStack
                modifiers={modifiers()
                  .frame({ width: 30, height: 30 })
                  .background(
                    <Circle
                      modifiers={modifiers().foregroundStyle(
                        isDark ? "rgba(28, 28, 30, 0.82)" : "rgba(255, 255, 255, 0.88)",
                      )}
                    />,
                  )
                  .clipShape("circle")}
              >
                <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} initialFav={true} />
              </HStack>
            </HStack>
          ) : null}
        </ZStack>

        <VStack
          alignment="leading"
          spacing={3}
          modifiers={modifiers()
            .padding({ horizontal: 4, bottom: 2 })
            .frame({ width: coverSize, alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(() => openPlaylistSheet(item))}
        >
          <Text
            font="subheadline"
            bold
            foregroundStyle="label"
            lineLimit={2}
            modifiers={modifiers().frame({ width: coverSize, height: 38, alignment: "topLeading" })}
          >
            {item.name}
          </Text>
          <HStack spacing={4} modifiers={modifiers().frame({ width: coverSize, alignment: "leading" })}>
            <Text font="caption2" monospacedDigit foregroundStyle="secondaryLabel" lineLimit={1}>
              {`${item.songCount} 首`}
            </Text>
            <Spacer />
            {plays && !item.isMine ? (
              <Text font="caption2" monospacedDigit foregroundStyle="tertiaryLabel" lineLimit={1}>
                {`${plays}播`}
              </Text>
            ) : null}
          </HStack>
        </VStack>
      </VStack>
    </VStack>
  )
}
