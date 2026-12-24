import {
  Button,
  Device,
  EnvironmentValuesReader,
  HStack,
  Image,
  RoundedRectangle,
  Script,
  Spacer,
  Text,
  VStack,
  modifiers,
  useRef,
} from "scripting"
import type { Color } from "scripting"
import { supportsLiquidGlass } from "../../core/platform"
import { ACCENT } from "../ui"
import { presentChangelogSheet } from "./ChangelogSheet"
import {
  BorderedCard,
  HairlineDivider,
  SettingIconBadge,
  SettingsSectionHeader,
  StatusPill,
} from "./SettingsPrimitives"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  SETTINGS_ICON_RADIUS,
  SETTINGS_ICON_SIZE,
  SETTINGS_ROW_GAP,
  SETTINGS_ROW_TEXT_INSET,
  getSettingsContentWidth,
} from "./settings-layout"

const APP_VERSION = Script.metadata.version

export function SettingsFooter({ onLogout }: { onLogout: () => void }) {
  const confirmingRef = useRef(false)

  async function requestLogout() {
    if (confirmingRef.current) return
    confirmingRef.current = true
    void Haptics.transient(0.5, 0.5).catch(() => {})
    try {
      const confirmed = await Dialog.confirm({
        title: "退出当前账号",
        message: "将停止正在播放的曲目并清除本地安全会话，下次使用需要重新扫码。",
        cancelLabel: "保留登录",
        confirmLabel: "退出登录",
      })
      if (confirmed) {
        onLogout()
      }
    } finally {
      confirmingRef.current = false
    }
  }

  function openChangelog() {
    void Haptics.transient(0.3, 0.3).catch(() => {})
    void presentChangelogSheet()
  }

  const osVersion = String(Device.systemVersion || "18+")
  const renderLabel = supportsLiquidGlass ? "液态玻璃" : "系统材质"
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2)

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTone: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)"
        const logoutBorder: Color = isDark ? "rgba(255, 59, 48, 0.36)" : "rgba(255, 59, 48, 0.25)"
        const logoutSurface: Color = isDark ? "#2C1619" : "#FFF3F3"

        return (
          <VStack alignment="center" spacing={18} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            <VStack alignment="leading" spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
              <SettingsSectionHeader icon="info.circle.fill" title="关于客户端" />

              <BorderedCard
                borderColor={borderTone}
                surfaceColor="secondarySystemBackground"
                spacing={12}
              >
                <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <HStack
                    modifiers={modifiers()
                      .frame({ width: SETTINGS_ICON_SIZE, height: SETTINGS_ICON_SIZE })
                      .background(
                        <RoundedRectangle
                          cornerRadius={SETTINGS_ICON_RADIUS}
                          style="continuous"
                          modifiers={modifiers().foregroundStyle(
                            isDark ? "rgba(255, 59, 48, 0.18)" : "rgba(255, 59, 48, 0.12)",
                          )}
                        />,
                      )}
                  >
                    <Image systemName="music.note" font="subheadline" foregroundStyle={ACCENT} />
                  </HStack>

                  <VStack alignment="leading" spacing={2} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                    <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
                      QQ音乐第三方客户端
                    </Text>
                    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                      {`iOS ${osVersion} · ${renderLabel}`}
                    </Text>
                  </VStack>

                  <StatusPill text={`v${APP_VERSION}`} foreground="label" />
                </HStack>

                <HairlineDivider leading={SETTINGS_ROW_TEXT_INSET} />

                <HStack spacing={SETTINGS_ROW_GAP} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <SettingIconBadge systemName="server.rack" />
                  <Text font="subheadline" foregroundStyle="label">
                    数据来源
                  </Text>
                  <Spacer />
                  <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>
                    QQ 音乐官方接口
                  </Text>
                </HStack>

                <HairlineDivider leading={SETTINGS_ROW_TEXT_INSET} />

                <Button action={openChangelog} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    spacing={SETTINGS_ROW_GAP}
                    modifiers={modifiers()
                      .frame({ maxWidth: "infinity", alignment: "leading" })
                      .contentShape({ type: "rect", cornerRadius: 10, style: "continuous" })}
                  >
                    <SettingIconBadge systemName="doc.text.fill" />
                    <Text font="subheadline" foregroundStyle="label">
                      更新日志
                    </Text>
                    <Spacer />
                    <HStack spacing={5}>
                      <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>
                        查看记录
                      </Text>
                      <Image systemName="chevron.right" font="caption" bold foregroundStyle="tertiaryLabel" />
                    </HStack>
                  </HStack>
                </Button>
              </BorderedCard>
            </VStack>

            <Button
              action={() => {
                void requestLogout()
              }}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <VStack
                spacing={0}
                modifiers={modifiers()
                  .padding(SETTINGS_CARD_BORDER)
                  .background(logoutBorder)
                  .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })}
              >
                <HStack
                  spacing={8}
                  modifiers={modifiers()
                    .padding({ vertical: 14 })
                    .frame({ width: innerWidth, alignment: "center" })
                    .background(logoutSurface)
                    .clipShape({
                      type: "rect",
                      cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
                      style: "continuous",
                    })
                    .contentShape({
                      type: "rect",
                      cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
                      style: "continuous",
                    })}
                >
                  <Image
                    systemName="rectangle.portrait.and.arrow.right"
                    font="subheadline"
                    foregroundStyle={ACCENT}
                  />
                  <Text font="subheadline" bold foregroundStyle={ACCENT}>
                    退出当前账号
                  </Text>
                </HStack>
              </VStack>
            </Button>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}
