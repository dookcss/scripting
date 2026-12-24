import {
  Button,
  FlowLayout,
  HStack,
  Image,
  Navigation,
  Text,
  VStack,
  modifiers,
} from "scripting"
import { BrowseCollectionSheet } from "../browse/BrowseCollectionSheet"
import { BrowseCategoryMoodGrid } from "../browse/BrowseRecommendShelves"
import { SETTINGS_CARD_BORDER, getSettingsContentWidth } from "../settings/settings-layout"
import { BorderedCard } from "../settings/SettingsPrimitives"
import { ACCENT } from "../ui"
import { SearchSectionHeader, searchBorderColor } from "./SearchPrimitives"

export function SearchDiscoverySection({
  history,
  suggestions,
  isDark,
  onSelectQuery,
  onRemoveHistory,
  onClearHistory,
}: {
  history: readonly string[]
  suggestions: readonly string[]
  isDark: boolean
  onSelectQuery: (query: string) => void
  onRemoveHistory: (query: string) => void
  onClearHistory: () => void
}) {
  const contentWidth = getSettingsContentWidth()

  return (
    <VStack
      alignment="center"
      spacing={22}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      {history.length > 0 ? (
        <RecentHistorySection
          history={history}
          isDark={isDark}
          onSelectQuery={onSelectQuery}
          onRemoveHistory={onRemoveHistory}
          onClearHistory={onClearHistory}
        />
      ) : null}

      {suggestions.length > 0 ? (
        <SearchSuggestionsSection
          suggestions={suggestions}
          isDark={isDark}
          onSelectQuery={onSelectQuery}
        />
      ) : null}

      <SearchDirectorySection isDark={isDark} />
    </VStack>
  )
}

function RecentHistorySection({
  history,
  isDark,
  onSelectQuery,
  onRemoveHistory,
  onClearHistory,
}: {
  history: readonly string[]
  isDark: boolean
  onSelectQuery: (query: string) => void
  onRemoveHistory: (query: string) => void
  onClearHistory: () => void
}) {
  const contentWidth = getSettingsContentWidth()
  const borderTint = searchBorderColor(isDark)

  return (
    <VStack
      alignment="leading"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
    >
      <SearchSectionHeader
        icon="clock.arrow.circlepath"
        title="最近搜索"
        count={history.length}
        trailing={
          <Button action={onClearHistory} modifiers={modifiers().buttonStyle("plain")}>
            <HStack spacing={4}>
              <Image systemName="trash" font="caption2" foregroundStyle="secondaryLabel" />
              <Text font="caption" bold foregroundStyle="secondaryLabel">
                清空
              </Text>
            </HStack>
          </Button>
        }
      />

      <FlowLayout horizontalSpacing={8} verticalSpacing={8}>
        {history.map(item => (
          <HStack
            key={`hist-${item}`}
            spacing={0}
            modifiers={modifiers()
              .padding(1)
              .background(borderTint)
              .clipShape("capsule")}
          >
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ leading: 12, trailing: 6, vertical: 6 })
                .background("secondarySystemBackground")
                .clipShape("capsule")}
            >
              <Text
                font="subheadline"
                foregroundStyle="label"
                lineLimit={1}
                modifiers={modifiers()
                  .contentShape("rect")
                  .onTapGesture(() => onSelectQuery(item))}
              >
                {item}
              </Text>

              <Button
                action={() => onRemoveHistory(item)}
                modifiers={modifiers()
                  .buttonStyle("plain")
                  .accessibilityLabel(`删除历史 ${item}`)}
              >
                <HStack modifiers={modifiers().frame({ width: 20, height: 20 }).contentShape("circle")}>
                  <Image systemName="xmark.circle.fill" font="caption" foregroundStyle="tertiaryLabel" />
                </HStack>
              </Button>
            </HStack>
          </HStack>
        ))}
      </FlowLayout>
    </VStack>
  )
}

function SearchSuggestionsSection({
  suggestions,
  isDark,
  onSelectQuery,
}: {
  suggestions: readonly string[]
  isDark: boolean
  onSelectQuery: (query: string) => void
}) {
  const contentWidth = getSettingsContentWidth()
  const borderTint = searchBorderColor(isDark)

  return (
    <VStack
      alignment="leading"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
    >
      <SearchSectionHeader icon="sparkles" iconTint={ACCENT} title="热门搜索" />
      <FlowLayout horizontalSpacing={8} verticalSpacing={8}>
        {suggestions.map(term => (
          <Button
            key={term}
            action={() => onSelectQuery(term)}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack
              spacing={0}
              modifiers={modifiers()
                .padding(1)
                .background(borderTint)
                .clipShape("capsule")}
            >
              <HStack
                spacing={6}
                modifiers={modifiers()
                  .padding({ horizontal: 13, vertical: 8 })
                  .background("secondarySystemBackground")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Image systemName="magnifyingglass" font="caption2" foregroundStyle="tertiaryLabel" />
                <Text font="subheadline" foregroundStyle="label" lineLimit={1}>
                  {term}
                </Text>
              </HStack>
            </HStack>
          </Button>
        ))}
      </FlowLayout>
    </VStack>
  )
}

function SearchDirectorySection({ isDark }: { isDark: boolean }) {
  const contentWidth = getSettingsContentWidth()
  const borderTint = searchBorderColor(isDark)
  const iconBadgeBg = isDark ? "rgba(255, 69, 58, 0.16)" : "rgba(255, 59, 48, 0.10)"

  function openToplists() {
    Navigation.present({
      element: <BrowseCollectionSheet kind="toplists" />,
      modalPresentationStyle: "pageSheet",
    })
  }

  return (
    <VStack
      alignment="center"
      spacing={18}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <Button
        action={openToplists}
        modifiers={modifiers().buttonStyle("plain").accessibilityLabel("打开排行榜")}
      >
        <BorderedCard
          borderColor={borderTint}
          surfaceColor="secondarySystemBackground"
          borderWidth={SETTINGS_CARD_BORDER}
          cornerRadius={18}
          contentPadding={{ horizontal: 14, vertical: 13 }}
          spacing={0}
        >
          <HStack
            spacing={12}
            alignment="center"
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <HStack
              modifiers={modifiers()
                .frame({ width: 40, height: 40 })
                .background(iconBadgeBg)
                .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
            >
              <Image systemName="chart.bar.fill" font="subheadline" bold foregroundStyle={ACCENT} />
            </HStack>

            <VStack
              alignment="leading"
              spacing={3}
              modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
            >
              <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
                排行榜
              </Text>
              <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                飙升榜、热歌榜、地区榜与全球音乐风向
              </Text>
            </VStack>

            <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
          </HStack>
        </BorderedCard>
      </Button>

      <BrowseCategoryMoodGrid isDark={isDark} />
    </VStack>
  )
}
