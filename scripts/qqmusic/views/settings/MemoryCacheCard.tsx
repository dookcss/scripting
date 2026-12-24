import {
  Button,
  EnvironmentValuesReader,
  HStack,
  Image,
  ProgressView,
  Text,
  VStack,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { clearApiCaches, getApiCacheStats } from "../../core/api"
import { clearImageCache, getImageCacheStats } from "../../core/image"
import { ACCENT } from "../ui"
import { useViewVisible } from "../ViewActivity"
import { BorderedCard, HairlineDivider, SettingsSectionHeader } from "./SettingsPrimitives"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_PADDING,
  SETTINGS_TILE_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "./settings-layout"

interface CacheStatsSnapshot {
  imageCount: number
  imageMax: number
  lyricCount: number
  lyricMax: number
  playUrlCount: number
  playUrlMax: number
}

function readCacheStats(): CacheStatsSnapshot {
  const img = getImageCacheStats()
  const api = getApiCacheStats()
  return {
    imageCount: img.count,
    imageMax: img.max,
    lyricCount: api.lyricCount,
    lyricMax: api.lyricMax,
    playUrlCount: api.playUrlCount,
    playUrlMax: api.playUrlMax,
  }
}

export function MemoryCacheCard() {
  const visible = useViewVisible()
  const [stats, setStats] = useState<CacheStatsSnapshot>(readCacheStats)
  const [notice, setNotice] = useState("")
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (visible) {
      setStats(readCacheStats())
    }
  }, [visible])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current)
        noticeTimerRef.current = null
      }
    }
  }, [])

  const totalItems = stats.imageCount + stats.lyricCount + stats.playUrlCount
  const contentWidth = getSettingsContentWidth()
  const innerUsableWidth = Math.max(
    120,
    contentWidth - (SETTINGS_CARD_BORDER + SETTINGS_CARD_PADDING) * 2,
  )
  const tileGrid = splitColumns(innerUsableWidth, 3, 8)

  function showNotice(text: string) {
    setNotice(text)
    if (noticeTimerRef.current !== null) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null
      setNotice("")
    }, 3_200)
  }

  function handleClearCaches() {
    if (totalItems === 0) {
      void Haptics.transient(0.25, 0.3).catch(() => {})
      showNotice("当前内存缓存已处于清空状态")
      return
    }
    const clearedImages = clearImageCache()
    const { playUrlCleared, lyricCleared } = clearApiCaches()
    const totalCleared = clearedImages + playUrlCleared + lyricCleared
    void Haptics.transient(0.55, 0.45).catch(() => {})
    void withAnimation(Animation.snappy({ duration: 0.25 }), () => {
      setStats(readCacheStats())
    })
    showNotice(`已释放 ${totalCleared} 项内存缓存（封面 ${clearedImages}、歌词 ${lyricCleared}、直链 ${playUrlCleared}）`)
  }

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            <SettingsSectionHeader
              icon="memorychip"
              title="运行缓存"
              trailing={
                <Button action={handleClearCaches} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    spacing={4}
                    modifiers={modifiers()
                      .padding({ horizontal: 10, vertical: 5 })
                      .background(
                        totalItems > 0
                          ? (isDark ? "rgba(255, 59, 48, 0.16)" : "rgba(255, 59, 48, 0.10)")
                          : "tertiarySystemFill",
                      )
                      .clipShape("capsule")
                      .contentShape("capsule")}
                  >
                    <Image
                      systemName="sparkles"
                      font="caption2"
                      foregroundStyle={totalItems > 0 ? ACCENT : "tertiaryLabel"}
                    />
                    <Text
                      font="caption2"
                      bold
                      foregroundStyle={totalItems > 0 ? ACCENT : "secondaryLabel"}
                      lineLimit={1}
                    >
                      {totalItems > 0 ? `释放 ${totalItems} 项` : "已释放"}
                    </Text>
                  </HStack>
                </Button>
              }
            />

            <BorderedCard
              borderColor={borderTone}
              surfaceColor="secondarySystemBackground"
              spacing={12}
            >
              <HStack
                spacing={tileGrid.gap}
                modifiers={modifiers().frame({ width: innerUsableWidth, alignment: "center" })}
              >
                <CacheMetricTile
                  width={tileGrid.itemWidth}
                  icon="photo.stack"
                  label="专辑封面"
                  count={stats.imageCount}
                  max={stats.imageMax}
                  tint={ACCENT}
                />
                <CacheMetricTile
                  width={tileGrid.itemWidth}
                  icon="quote.bubble"
                  label="同步歌词"
                  count={stats.lyricCount}
                  max={stats.lyricMax}
                  tint="systemBlue"
                />
                <CacheMetricTile
                  width={tileGrid.itemWidth}
                  icon="link"
                  label="播放直链"
                  count={stats.playUrlCount}
                  max={stats.playUrlMax}
                  tint="systemGreen"
                />
              </HStack>

              {notice ? (
                <VStack alignment="leading" spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <HairlineDivider leading={0} />
                  <HStack spacing={6} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                    <Image systemName="checkmark.circle.fill" font="caption2" foregroundStyle="systemGreen" />
                    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
                      {notice}
                    </Text>
                  </HStack>
                </VStack>
              ) : null}
            </BorderedCard>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function CacheMetricTile({
  width,
  icon,
  label,
  count,
  max,
  tint,
}: {
  width: number
  icon: string
  label: string
  count: number
  max: number
  tint: Color
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, count / max)) : 0

  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={modifiers()
        .padding(10)
        .frame({ width, height: 76, alignment: "leading" })
        .background("tertiarySystemBackground")
        .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })}
    >
      <HStack spacing={4}>
        <Image systemName={icon} font="caption2" foregroundStyle="secondaryLabel" />
        <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
          {label}
        </Text>
      </HStack>

      <HStack alignment="firstTextBaseline" spacing={2}>
        <Text font="headline" bold monospacedDigit foregroundStyle="label" contentTransition="numericText">
          {String(count)}
        </Text>
        <Text font="caption2" monospacedDigit foregroundStyle="tertiaryLabel">
          {`/${max}`}
        </Text>
      </HStack>

      <ProgressView
        value={ratio}
        total={1}
        progressViewStyle="linear"
        modifiers={modifiers().tint(tint)}
      />
    </VStack>
  )
}
