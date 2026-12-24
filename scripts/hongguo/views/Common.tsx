import {
  HStack,
  Image,
  LazyVGrid,
  ProgressView,
  RoundedRectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  useEffect,
  useState,
} from "scripting"
import type { SeriesCard } from "../core/types"

export const BRAND_COLOR = "#EE5C62"

export const FILL_LEADING = { maxWidth: "infinity", alignment: "leading" } as const

export const FILL_CENTER = { maxWidth: "infinity", alignment: "center" } as const

export const PAGE_FRAME = {
  maxWidth: "infinity",
  maxHeight: "infinity",
  alignment: "topLeading",
} as const

export function CoverImage({
  url,
  width,
  height,
  cornerRadius = 8,
}: {
  url: string
  width: number
  height: number
  cornerRadius?: number
}) {
  const placeholder = (
    <VStack
      alignment="center"
      frame={{ width, height }}
      background="secondarySystemBackground"
    >
      <Image systemName="film" foregroundStyle="tertiaryLabel" />
    </VStack>
  )

  if (!url) {
    return (
      <VStack
        frame={{ width, height }}
        clipShape={{ type: "rect", cornerRadius }}
      >
        {placeholder}
      </VStack>
    )
  }

  return (
    <Image
      imageUrl={url}
      frame={{ width, height }}
      clipShape={{ type: "rect", cornerRadius }}
      resizable={true}
      scaleToFill={true}
      placeholder={placeholder}
    />
  )
}

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size))
  }
  return result
}

export function MetaChip({ icon, text }: { icon: string; text: string }) {
  if (!text) return null

  return (
    <HStack spacing={3} alignment="center">
      <Image
        systemName={icon}
        font="caption2"
        foregroundStyle={BRAND_COLOR}
      />
      <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
        {text}
      </Text>
    </HStack>
  )
}

export function TagChip({ text }: { text: string }) {
  return (
    <Text
      font="caption2"
      foregroundStyle="secondaryLabel"
      padding={{ horizontal: 7, vertical: 3 }}
      background={{
        style: "secondarySystemBackground",
        shape: { type: "rect", cornerRadius: 6 },
      }}
    >
      {text}
    </Text>
  )
}

function resolveCardMeta(series: SeriesCard): { kind: "heat" | "tag"; text: string } | null {
  const heatText = series.hot_score_data?.text
  if (heatText) return { kind: "heat", text: heatText }

  const categoryName = (series.category_list ?? [])[0]?.name
  if (categoryName) return { kind: "tag", text: categoryName }

  const tagName = (series.tags ?? [])[0]
  if (tagName) return { kind: "tag", text: tagName }

  return null
}

export function SeriesCardView({
  series,
  width,
  onSelect,
}: {
  series: SeriesCard
  width: number
  onSelect: (series: SeriesCard) => void
}) {
  const coverHeight = Math.round((width * 3) / 2)
  const meta = resolveCardMeta(series)

  return (
    <VStack
      alignment="leading"
      spacing={6}
      frame={{ width }}
      onTapGesture={() => onSelect(series)}
    >
      <ZStack frame={{ width, height: coverHeight }}>
        <CoverImage url={series.series_cover} width={width} height={coverHeight} />

        <VStack spacing={0} frame={{ width, height: coverHeight }}>
          <Spacer />
          <HStack
            alignment="center"
            frame={{ width }}
            padding={{ horizontal: 6, vertical: 4 }}
          >
            <Text
              font="caption2"
              foregroundStyle="white"
              padding={{ horizontal: 5, vertical: 2 }}
              background={{ style: "rgba(0,0,0,0.6)", shape: { type: "rect", cornerRadius: 4 } }}
            >
              {series.episode_right_text ?? `全${series.episode_cnt}集`}
            </Text>
            <Spacer />
          </HStack>
        </VStack>
      </ZStack>

      <Text
        font="footnote"
        lineLimit={2}
        frame={FILL_LEADING}
        multilineTextAlignment="leading"
      >
        {series.series_title}
      </Text>

      {meta ? (
        <HStack spacing={4} alignment="center" frame={{ width, height: 18, alignment: "leading" }}>
          {meta.kind === "heat" ? <MetaChip icon="flame.fill" text={meta.text} /> : <TagChip text={meta.text} />}
        </HStack>
      ) : null}
    </VStack>
  )
}

export const PAGE_H_PADDING = 16

export const CONTENT_WIDTH = Device.screen.width - PAGE_H_PADDING * 2

const GRID_COLUMN_COUNT = 3
const GRID_SPACING = 10

export const GRID_CARD_WIDTH = Math.floor(
  (CONTENT_WIDTH - GRID_SPACING * (GRID_COLUMN_COUNT - 1)) / GRID_COLUMN_COUNT
)

const SKELETON_BASE = "#E6E6EE"
const SKELETON_SHINE = "rgba(255,255,255,0.45)"

const SHIMMER_DURATION = 1.6

const SHIMMER_GRADIENT = gradient("linear", {
  colors: ["rgba(255,255,255,0)", SKELETON_SHINE, "rgba(255,255,255,0)"],
  startPoint: "leading",
  endPoint: "trailing",
})

export function SkeletonBlock({
  width,
  height,
  cornerRadius = 6,
  phase,
}: {
  width: number
  height: number
  cornerRadius?: number
  phase: number
}) {

  const shineHeight = height * 2.6

  const shineWidth = width > 180 ? 46 : Math.min(width * 0.5, 90)

  const travelStart = -shineWidth
  const travelEnd = width + shineWidth

  return (
    <ZStack
      frame={{ width, height, alignment: "leading" }}
      background={SKELETON_BASE}
      clipShape={{ type: "rect", cornerRadius }}
      alignment="leading"
    >
      <VStack
        frame={{ width: shineWidth, height: shineHeight }}
        offset={{ x: travelStart + phase * (travelEnd - travelStart), y: 0 }}
        animation={{ animation: Animation.linear(SHIMMER_DURATION).repeatForever(false), value: phase }}
      >
        <VStack
          frame={{ width: shineWidth, height: shineHeight }}
          background={SHIMMER_GRADIENT}
          rotationEffect={-25}
        />
      </VStack>
    </ZStack>
  )
}

function useShimmerPhase(): number {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    setPhase(1)
  }, [])
  return phase
}

export function LoadingView({ text = "加载中…" }: { text?: string }) {
  return (
    <VStack alignment="center" spacing={10} padding={{ vertical: 40 }} frame={FILL_CENTER}>
      <ProgressView />
      <Text font="footnote" foregroundStyle="secondaryLabel">
        {text}
      </Text>
    </VStack>
  )
}

export function SkeletonCardRow({ count = 4, cardWidth = 112 }: { count?: number; cardWidth?: number }) {
  const phase = useShimmerPhase()
  const coverHeight = Math.round((cardWidth * 3) / 2)

  return (
    <VStack alignment="leading" spacing={10} frame={FILL_LEADING}>
      <VStack alignment="leading" padding={{ horizontal: PAGE_H_PADDING }} frame={FILL_LEADING}>
        <SkeletonBlock width={80} height={18} phase={phase} />
      </VStack>

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={12} alignment="top" padding={{ horizontal: PAGE_H_PADDING }}>
          {Array.from({ length: count }, (_, index) => (
            <VStack key={index} alignment="leading" spacing={6} frame={{ width: cardWidth }}>
              <SkeletonBlock width={cardWidth} height={coverHeight} cornerRadius={8} phase={phase} />
              <SkeletonBlock width={cardWidth} height={12} phase={phase} />
              <SkeletonBlock width={Math.round(cardWidth * 0.6)} height={12} phase={phase} />
            </VStack>
          ))}
        </HStack>
      </ScrollView>
    </VStack>
  )
}

export function SkeletonGrid({
  count = 12,
  columns = GRID_COLUMN_COUNT,
}: {
  count?: number
  columns?: number
}) {
  const phase = useShimmerPhase()
  const coverHeight = Math.round((GRID_CARD_WIDTH * 3) / 2)
  const rows = Math.ceil(count / columns)

  return (
    <VStack alignment="leading" spacing={16} frame={FILL_LEADING} padding={{ horizontal: PAGE_H_PADDING }}>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <HStack key={rowIndex} spacing={GRID_SPACING} alignment="top" frame={FILL_LEADING}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <VStack key={columnIndex} alignment="leading" spacing={6} frame={{ width: GRID_CARD_WIDTH }}>
              <SkeletonBlock
                width={GRID_CARD_WIDTH}
                height={coverHeight}
                cornerRadius={8}
                phase={phase}
              />
              <SkeletonBlock width={GRID_CARD_WIDTH} height={12} phase={phase} />
            </VStack>
          ))}
        </HStack>
      ))}
    </VStack>
  )
}

export function SkeletonRankList({ count = 5 }: { count?: number }) {
  const phase = useShimmerPhase()

  const textWidth = CONTENT_WIDTH - 24 - 12 - 72 - 12

  return (
    <VStack alignment="leading" spacing={0} frame={FILL_LEADING}>
      {Array.from({ length: count }, (_, index) => (
        <HStack
          key={index}
          spacing={12}
          alignment="top"
          padding={{ horizontal: PAGE_H_PADDING, vertical: 10 }}
          frame={FILL_LEADING}
        >
          <SkeletonBlock width={24} height={24} phase={phase} />
          <SkeletonBlock width={72} height={100} cornerRadius={8} phase={phase} />

          <VStack alignment="leading" spacing={8} frame={{ width: textWidth }}>
            <SkeletonBlock width={textWidth} height={16} phase={phase} />
            <SkeletonBlock width={textWidth} height={12} phase={phase} />
            <SkeletonBlock width={Math.round(textWidth * 0.55)} height={12} phase={phase} />
          </VStack>
        </HStack>
      ))}
    </VStack>
  )
}

export function SkeletonHome({ sections = 2 }: { sections?: number }) {
  const phase = useShimmerPhase()

  return (
    <VStack alignment="leading" spacing={22} padding={{ bottom: 24 }} frame={FILL_LEADING}>
      <VStack alignment="leading" padding={{ horizontal: PAGE_H_PADDING }} frame={FILL_LEADING}>
        <SkeletonBlock width={CONTENT_WIDTH} height={180} cornerRadius={12} phase={phase} />
      </VStack>

      {Array.from({ length: sections }, (_, index) => (
        <SkeletonCardRow key={index} />
      ))}
    </VStack>
  )
}

export function SkeletonDetail() {
  const phase = useShimmerPhase()

  const headTextWidth = CONTENT_WIDTH - 108 - 14

  const episodeSpacing = 8
  const episodeCols = 5
  const episodeBtnWidth = Math.floor(
    (CONTENT_WIDTH - episodeSpacing * (episodeCols - 1)) / episodeCols
  )

  return (
    <VStack alignment="leading" spacing={18} padding={{ bottom: 24 }} frame={FILL_LEADING}>

      <HStack spacing={14} alignment="top" padding={{ horizontal: PAGE_H_PADDING, top: 12 }} frame={FILL_LEADING}>
        <SkeletonBlock width={108} height={162} cornerRadius={10} phase={phase} />
        <VStack alignment="leading" spacing={10} frame={{ width: headTextWidth }}>
          <SkeletonBlock width={headTextWidth} height={22} phase={phase} />
          <SkeletonBlock width={Math.round(headTextWidth * 0.45)} height={14} phase={phase} />
          <SkeletonBlock width={Math.round(headTextWidth * 0.75)} height={14} phase={phase} />
        </VStack>
      </HStack>

      <VStack alignment="leading" spacing={8} padding={{ horizontal: PAGE_H_PADDING }} frame={FILL_LEADING}>
        <SkeletonBlock width={70} height={18} phase={phase} />
        <SkeletonBlock width={CONTENT_WIDTH} height={14} phase={phase} />
        <SkeletonBlock width={CONTENT_WIDTH} height={14} phase={phase} />
        <SkeletonBlock width={Math.round(CONTENT_WIDTH * 0.6)} height={14} phase={phase} />
      </VStack>

      <VStack alignment="leading" spacing={10} padding={{ horizontal: PAGE_H_PADDING }} frame={FILL_LEADING}>
        <SkeletonBlock width={60} height={18} phase={phase} />
        <VStack alignment="leading" spacing={episodeSpacing} frame={FILL_LEADING}>
          {Array.from({ length: 3 }, (_, rowIndex) => (
            <HStack key={rowIndex} spacing={episodeSpacing} alignment="center" frame={FILL_LEADING}>
              {Array.from({ length: episodeCols }, (_, colIndex) => (
                <SkeletonBlock
                  key={colIndex}
                  width={episodeBtnWidth}
                  height={34}
                  cornerRadius={6}
                  phase={phase}
                />
              ))}
            </HStack>
          ))}
        </VStack>
      </VStack>
    </VStack>
  )
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <VStack alignment="center" spacing={12} padding={{ vertical: 40, horizontal: 24 }} frame={FILL_CENTER}>
      <Image systemName="exclamationmark.triangle" font="title2" foregroundStyle="systemOrange" />
      <Text font="footnote" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
        {message}
      </Text>
      <Text
        font="footnote"
        foregroundStyle="white"
        padding={{ horizontal: 16, vertical: 7 }}
        background={{ style: BRAND_COLOR, shape: { type: "rect", cornerRadius: 8 } }}
        onTapGesture={onRetry}
      >
        重试
      </Text>
    </VStack>
  )
}

export function EmptyView({ text }: { text: string }) {
  return (
    <VStack alignment="center" spacing={10} padding={{ vertical: 50 }} frame={FILL_CENTER}>
      <Image systemName="tray" font="title2" foregroundStyle="tertiaryLabel" />
      <Text font="footnote" foregroundStyle="secondaryLabel">
        {text}
      </Text>
    </VStack>
  )
}

export function SeriesGrid({
  seriesList,
  onSelect,
}: {
  seriesList: SeriesCard[]
  onSelect: (series: SeriesCard) => void
}) {
  const rows = chunk(seriesList, GRID_COLUMN_COUNT)

  return (
    <VStack
      alignment="leading"
      spacing={16}
      padding={{ horizontal: PAGE_H_PADDING }}
      frame={FILL_LEADING}
    >
      {rows.map((row, rowIndex) => (
        <HStack key={rowIndex} spacing={GRID_SPACING} alignment="top" frame={FILL_LEADING}>
          {row.map(series => (
            <SeriesCardView
              key={series.series_id}
              series={series}
              width={GRID_CARD_WIDTH}
              onSelect={onSelect}
            />
          ))}

          {row.length < GRID_COLUMN_COUNT
            ? Array.from({ length: GRID_COLUMN_COUNT - row.length }).map((_, i) => (
                <VStack key={`fill-${i}`} frame={{ width: GRID_CARD_WIDTH }} />
              ))
            : null}
        </HStack>
      ))}
    </VStack>
  )
}

export function HorizontalSection({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: any
}) {
  return (
    <VStack alignment="leading" spacing={10} frame={FILL_LEADING}>
      <VStack alignment="leading" spacing={2} padding={{ horizontal: 16 }} frame={FILL_LEADING}>
        <Text font="headline" bold>
          {title}
        </Text>
        {subtitle ? (
          <Text font="caption" foregroundStyle="secondaryLabel">
            {subtitle}
          </Text>
        ) : null}
      </VStack>
      {children}
    </VStack>
  )
}

export { Spacer, RoundedRectangle }
