import {
  AirPlayRoutePicker,
  Button,
  EnvironmentValuesReader,
  HStack,
  Image,
  Text,
  Toggle,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { PlaybackMode, musicPlayer } from "../../core/player-manager"
import { ACCENT } from "../ui"
import { useViewVisible } from "../ViewActivity"
import {
  BorderedCard,
  HairlineDivider,
  SettingIconBadge,
  SettingsSectionHeader,
} from "./SettingsPrimitives"
import {
  AudioRouteSummary,
  PLAYBACK_MODE_OPTIONS,
  describeAudioOutputPort,
} from "./settings-helpers"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_ROW_GAP,
  SETTINGS_ROW_TEXT_INSET,
  SETTINGS_TILE_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "./settings-layout"

const MODE_CARD_PADDING = 8

export function AudioRouteAndModeCard({
  mixEnabled,
  onToggleMix,
}: {
  mixEnabled: boolean
  onToggleMix: (enabled: boolean) => void
}) {
  const visible = useViewVisible()
  const [routeSummary, setRouteSummary] = useState<AudioRouteSummary>(() =>
    describeAudioOutputPort(null),
  )
  const [mode, setMode] = useState<PlaybackMode>(() => musicPlayer.getMode())

  useEffect(() => {
    if (!visible) return
    let alive = true

    const refreshRoute = () => {
      void SharedAudioSession.currentRoute
        .then(route => {
          if (!alive) return
          const output = route?.outputs?.[0] ?? null
          setRouteSummary(describeAudioOutputPort(output))
        })
        .catch(() => {
          if (!alive) return
          setRouteSummary(describeAudioOutputPort(null))
        })
    }

    refreshRoute()

    const onRouteChange = (_reason: unknown, current: { outputs?: Array<{ portType?: string; portName?: string }> }) => {
      if (!alive) return
      setRouteSummary(describeAudioOutputPort(current?.outputs?.[0] ?? null))
    }

    try {
      SharedAudioSession.addRouteChangeListener(onRouteChange)
    } catch {

    }

    const unsubscribeMode = musicPlayer.subscribeMode(nextMode => {
      if (alive) setMode(nextMode)
    })

    return () => {
      alive = false
      unsubscribeMode()
      try {
        SharedAudioSession.removeRouteChangeListener(onRouteChange)
      } catch {

      }
    }
  }, [visible])

  const contentWidth = getSettingsContentWidth()
  const modeInnerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2 - MODE_CARD_PADDING * 2)
  const modeGrid = splitColumns(modeInnerWidth, 4, 6)

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"
        const modeSelectedSurface: Color = isDark ? "#2C1619" : "#FFF2F2"

        return (
          <VStack alignment="center" spacing={18} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
              <SettingsSectionHeader icon="dot.radiowaves.left.and.right" title="音频通道与输出" />

              <BorderedCard
                borderColor={borderTone}
                surfaceColor="secondarySystemBackground"
                spacing={12}
              >
                <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <SettingIconBadge
                    systemName={routeSummary.icon}
                    tint={ACCENT}
                    badgeBackground={isDark ? "rgba(255, 59, 48, 0.16)" : "rgba(255, 59, 48, 0.10)"}
                  />

                  <VStack
                    alignment="leading"
                    spacing={2}
                    modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                  >
                    <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
                      {routeSummary.name}
                    </Text>
                    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                      {`${routeSummary.category} · ${mixEnabled ? "与其他 App 混音" : "独占系统输出"}`}
                    </Text>
                  </VStack>

                  <HStack
                    modifiers={modifiers()
                      .frame({ width: 34, height: 34 })
                      .background(isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)")
                      .clipShape("circle")}
                  >
                    <AirPlayRoutePicker
                      tintColor={{ light: "#1C1C1E", dark: "#FFFFFF" }}
                      activeTintColor={ACCENT}
                      accessibilityLabel="切换音频输出设备"
                      modifiers={modifiers().frame({ width: 34, height: 34 })}
                    />
                  </HStack>
                </HStack>

                <HairlineDivider leading={SETTINGS_ROW_TEXT_INSET} />

                <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <SettingIconBadge systemName="rectangle.on.rectangle" />
                  <Toggle value={mixEnabled} onChanged={onToggleMix}>
                    <Text font="subheadline" bold foregroundStyle="label">
                      与其他 App 混音
                    </Text>
                  </Toggle>
                </HStack>
              </BorderedCard>
            </VStack>

            <VStack alignment="center" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
              <SettingsSectionHeader icon="play.square.stack.fill" title="播放顺序策略" />

              <BorderedCard
                borderColor={borderTone}
                surfaceColor="secondarySystemBackground"
                contentPadding={MODE_CARD_PADDING}
                spacing={0}
              >
                <HStack
                  spacing={modeGrid.gap}
                  modifiers={modifiers().frame({ width: modeInnerWidth, alignment: "center" })}
                >
                  {PLAYBACK_MODE_OPTIONS.map(option => {
                    const selected = option.key === mode
                    return (
                      <Button
                        key={option.key}
                        action={() => {
                          if (selected) return
                          void Haptics.transient(0.35, 0.35).catch(() => {})
                          void withAnimation(Animation.snappy({ duration: 0.22 }), () => {
                            musicPlayer.setMode(option.key)
                            setMode(option.key)
                          })
                        }}
                        modifiers={modifiers().buttonStyle("plain")}
                      >
                        <VStack
                          spacing={5}
                          modifiers={modifiers()
                            .padding({ vertical: 8, horizontal: 4 })
                            .frame({ width: modeGrid.itemWidth, height: 58, alignment: "center" })
                            .background(selected ? modeSelectedSurface : "clear")
                            .clipShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })
                            .contentShape({ type: "rect", cornerRadius: SETTINGS_TILE_RADIUS, style: "continuous" })}
                        >
                          <Image
                            systemName={option.icon}
                            font="subheadline"
                            foregroundStyle={selected ? ACCENT : "secondaryLabel"}
                            symbolEffect={{ effect: "bounce", value: selected ? 1 : 0 }}
                          />
                          <Text
                            font="caption2"
                            bold={selected}
                            foregroundStyle={selected ? ACCENT : "secondaryLabel"}
                            lineLimit={1}
                          >
                            {option.label}
                          </Text>
                        </VStack>
                      </Button>
                    )
                  })}
                </HStack>
              </BorderedCard>
            </VStack>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}
