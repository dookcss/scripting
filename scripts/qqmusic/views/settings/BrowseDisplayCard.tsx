import {
  EnvironmentValuesReader,
  HStack,
  Text,
  Toggle,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import type { Color } from "scripting"
import {
  isBrowseFocusBannerEnabled,
  setBrowseFocusBannerEnabled,
  subscribeBrowseFocusBanner,
} from "../../core/preferences"
import { ACCENT } from "../ui"
import { useViewVisible } from "../ViewActivity"
import {
  BorderedCard,
  SettingIconBadge,
  SettingsSectionHeader,
} from "./SettingsPrimitives"
import {
  SETTINGS_ROW_GAP,
  getSettingsContentWidth,
} from "./settings-layout"

export function BrowseDisplayCard() {
  const visible = useViewVisible()
  const [showFocusBanner, setShowFocusBanner] = useState(() => isBrowseFocusBannerEnabled())

  useEffect(() => {
    return subscribeBrowseFocusBanner(enabled => {
      setShowFocusBanner(enabled)
    })
  }, [])

  useEffect(() => {
    if (!visible) return
    const latest = isBrowseFocusBannerEnabled()
    setShowFocusBanner(prev => (prev === latest ? prev : latest))
  }, [visible])

  function handleToggleFocusBanner(enabled: boolean) {
    void Haptics.transient(0.35, 0.35).catch(() => {})
    setShowFocusBanner(enabled)
    setBrowseFocusBannerEnabled(enabled)
  }

  const contentWidth = getSettingsContentWidth()

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"

        return (
          <VStack
            alignment="center"
            spacing={10}
            modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
          >
            <SettingsSectionHeader icon="rectangle.grid.1x2.fill" title="界面显示" />

            <BorderedCard
              borderColor={borderTone}
              surfaceColor="secondarySystemBackground"
              spacing={12}
            >
              <HStack
                spacing={SETTINGS_ROW_GAP}
                modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
              >
                <SettingIconBadge
                  systemName="photo.on.rectangle.angled"
                  tint={showFocusBanner ? ACCENT : "secondaryLabel"}
                  badgeBackground={
                    showFocusBanner
                      ? (isDark ? "rgba(255, 59, 48, 0.16)" : "rgba(255, 59, 48, 0.10)")
                      : "tertiarySystemBackground"
                  }
                />
                <Toggle value={showFocusBanner} onChanged={handleToggleFocusBanner}>
                  <Text font="subheadline" bold foregroundStyle="label">
                    首页焦点图卡片
                  </Text>
                </Toggle>
              </HStack>
            </BorderedCard>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}
