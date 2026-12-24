import {
  Button,
  EnvironmentValuesReader,
  HStack,
  Image,
  Navigation,
  Spacer,
  Text,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { QUALITY_SPECS, QualityKey, QualitySpec, coverUrl, qualitySpec } from "../../core/api"
import { PlaybackState, musicPlayer } from "../../core/player-manager"
import { CoverBox } from "../CoverBox"
import { PlaybackBars } from "../PlaybackBars"
import { PlayerView } from "../PlayerView"
import { ACCENT } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import { useViewVisible } from "../ViewActivity"
import { BorderedCard, SettingsSectionHeader } from "./SettingsPrimitives"
import { describeQualityVisual } from "./settings-helpers"
import {
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "./settings-layout"

const QUALITY_ROWS: readonly QualitySpec[][] = [
  QUALITY_SPECS.slice(0, 2),
  QUALITY_SPECS.slice(2, 4),
]

const QUALITY_CARD_BORDER = 1.5
const QUALITY_CARD_HEIGHT = 92
const QUALITY_CARD_RADIUS = 18

function NowPlayingQualityTelemetry() {
  const visible = useViewVisible()
  const [state, setState] = useState<PlaybackState>(() => musicPlayer.getState())

  useEffect(() => {
    if (!visible) return
    return musicPlayer.subscribe(next => {
      setState(prev => {
        if (
          prev.currentSong?.mid === next.currentSong?.mid &&
          prev.isPlaying === next.isPlaying &&
          prev.actualQuality === next.actualQuality &&
          prev.qualityDegraded === next.qualityDegraded &&
          prev.qualityNote === next.qualityNote &&
          prev.statusText === next.statusText
        ) {
          return prev
        }
        return next
      })
    })
  }, [visible])

  const song = state.currentSong
  if (!song) return null

  return (
    <PlaybackTelemetryBar
      song={song}
      isPlaying={state.isPlaying}
      actualQuality={state.actualQuality}
      qualityDegraded={state.qualityDegraded}
      qualityNote={state.qualityNote}
      statusText={state.statusText}
      onOpen={() => {
        Navigation.present({
          element: <PlayerView song={song} />,
          modalPresentationStyle: "pageSheet",
        })
      }}
    />
  )
}

export function PlaybackTelemetryBar({
  song,
  isPlaying,
  actualQuality,
  qualityDegraded,
  qualityNote,
  statusText,
  onOpen,
}: {
  song: { name: string; albumMid: string }
  isPlaying: boolean
  actualQuality: QualityKey | null
  qualityDegraded: boolean
  qualityNote: string
  statusText: string
  onOpen: () => void
}) {
  const cover = useRemoteImage(song.albumMid ? coverUrl(song.albumMid) : "")
  const actualSpec = actualQuality ? qualitySpec(actualQuality) : null
  const actualVisual = actualQuality ? describeQualityVisual(actualQuality) : null
  const statusDetail = qualityDegraded && qualityNote
    ? qualityNote
    : actualSpec && actualVisual
      ? `正在以 ${actualSpec.label}（${actualVisual.badge}）输出`
      : statusText || "已就绪，点击打开播放页"

  return (
    <Button action={onOpen} modifiers={modifiers().buttonStyle("plain")}>
      <BorderedCard
        borderColor={qualityDegraded ? "systemOrange" : "separator"}
        surfaceColor="secondarySystemBackground"
        borderWidth={1}
        cornerRadius={SETTINGS_CARD_RADIUS}
        contentPadding={{ horizontal: 14, vertical: 11 }}
        spacing={0}
      >
        <HStack spacing={12} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <CoverBox image={cover} size={38} cornerRadius={10} />

          <VStack
            alignment="leading"
            spacing={2}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {song.name}
            </Text>
            <Text
              font="caption"
              foregroundStyle={qualityDegraded ? "systemOrange" : "secondaryLabel"}
              lineLimit={1}
            >
              {statusDetail}
            </Text>
          </VStack>

          <PlaybackBars active={isPlaying} barRgb="255,59,48" barCount={5} barWidth={2.5} barGap={3} maxHeight={16} fillWidth={false} />
          <Image systemName="chevron.right" font="caption2" foregroundStyle="tertiaryLabel" />
        </HStack>
      </BorderedCard>
    </Button>
  )
}

export function QualityMatrixCard({
  quality,
  onSelectQuality,
}: {
  quality: QualityKey
  onSelectQuality: (key: QualityKey) => void
}) {
  const contentWidth = getSettingsContentWidth()
  const grid = splitColumns(contentWidth, 2, 10)
  const innerCardWidth = Math.max(80, grid.itemWidth - QUALITY_CARD_BORDER * 2)
  const innerCardHeight = QUALITY_CARD_HEIGHT - QUALITY_CARD_BORDER * 2

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const selectedSurface: Color = isDark ? "#2C1619" : "#FFF3F3"
        const idleSurface: Color = "secondarySystemBackground"
        const idleBorder: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            <SettingsSectionHeader icon="dial.medium.fill" title="音频质量" />

            <NowPlayingQualityTelemetry />

            <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
              {QUALITY_ROWS.map((row, rowIndex) => (
                <HStack
                  key={rowIndex}
                  spacing={grid.gap}
                  modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
                >
                  {row.map(spec => {
                    const selected = spec.key === quality
                    const visual = describeQualityVisual(spec.key)
                    return (
                      <Button
                        key={spec.key}
                        action={() => {
                          if (selected) return
                          void Haptics.transient(0.45, 0.5).catch(() => {})
                          void withAnimation(Animation.snappy({ duration: 0.24 }), () => {
                            onSelectQuality(spec.key)
                          })
                        }}
                        modifiers={modifiers().buttonStyle("plain")}
                      >
                        <VStack
                          alignment="center"
                          spacing={0}
                          modifiers={modifiers()
                            .padding(QUALITY_CARD_BORDER)
                            .background(selected ? ACCENT : idleBorder)
                            .clipShape({ type: "rect", cornerRadius: QUALITY_CARD_RADIUS, style: "continuous" })
                            .contentShape({ type: "rect", cornerRadius: QUALITY_CARD_RADIUS, style: "continuous" })}
                        >
                          <VStack
                            alignment="leading"
                            spacing={6}
                            modifiers={modifiers()
                              .padding(13)
                              .frame({ width: innerCardWidth, height: innerCardHeight, alignment: "topLeading" })
                              .background(selected ? selectedSurface : idleSurface)
                              .clipShape({
                                type: "rect",
                                cornerRadius: QUALITY_CARD_RADIUS - QUALITY_CARD_BORDER,
                                style: "continuous",
                              })}
                          >
                            <HStack modifiers={modifiers().frame({ maxWidth: "infinity" })}>
                              <Image
                                systemName={visual.icon}
                                font="subheadline"
                                foregroundStyle={selected ? ACCENT : "secondaryLabel"}
                                symbolEffect={{ effect: "bounce", value: selected ? 1 : 0 }}
                              />
                              <Spacer />
                              <Image
                                systemName={selected ? "checkmark.circle.fill" : "circle"}
                                font="subheadline"
                                foregroundStyle={selected ? ACCENT : "tertiaryLabel"}
                                contentTransition="symbolEffectReplace"
                              />
                            </HStack>

                            <VStack alignment="leading" spacing={2} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                              <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
                                {spec.label}
                              </Text>
                              <Text font="caption2" foregroundStyle={selected ? ACCENT : "secondaryLabel"} lineLimit={1}>
                                {`${visual.badge} · ${visual.tag}`}
                              </Text>
                            </VStack>
                          </VStack>
                        </VStack>
                      </Button>
                    )
                  })}
                </HStack>
              ))}
            </VStack>

            <Text
              font="caption"
              foregroundStyle="tertiaryLabel"
              modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
            >
              高档位受版权或会员限制不可用时自动平滑降级；切换将在下次点播生效。
            </Text>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}
