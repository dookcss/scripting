import {
  Button,
  Divider,
  HStack,
  Image,
  ScrollView,
  Text,
  Toggle,
  VStack,
  useState,
} from "scripting"
import {
  clearLog,
  getLogSize,
  isDebugEnabled,
  readLogTail,
  setDebugEnabled,
} from "../core/logger"
import { formatBytes } from "../core/format"
import { BRAND_COLOR, FILL_LEADING, PAGE_FRAME } from "./Common"

const LOG_PREVIEW_HEIGHT = 320

const LOG_PREVIEW_LINES = 120

const CARD_RADIUS = 12

function SectionTitle({ text }: { text: string }) {
  return (
    <Text font="footnote" foregroundStyle="secondaryLabel" padding={{ horizontal: 4 }}>
      {text}
    </Text>
  )
}

function Card({ children }: { children: any }) {
  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={{ maxWidth: "infinity" }}
      background="secondarySystemBackground"
      clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
    >
      {children}
    </VStack>
  )
}

function RowIcon({ systemName, brand = false }: { systemName: string; brand?: boolean }) {
  return (
    <Image
      systemName={systemName}
      font="body"
      foregroundStyle={brand ? BRAND_COLOR : "secondaryLabel"}
      frame={{ width: 24 }}
    />
  )
}

export function SettingsView() {
  const [debugEnabled, setDebugEnabledState] = useState(() => isDebugEnabled())
  const [logSize, setLogSize] = useState(() => getLogSize())
  const [logText, setLogText] = useState(() => readLogTail(LOG_PREVIEW_LINES))

  const refresh = () => {
    setLogSize(getLogSize())
    setLogText(readLogTail(LOG_PREVIEW_LINES))
  }

  const handleDebugChanged = (enabled: boolean) => {
    setDebugEnabled(enabled)
    setDebugEnabledState(enabled)
    refresh()
  }

  const handleClear = async () => {
    const confirmed = await Dialog.confirm({
      title: "清空日志",
      message: "将删除当前运行日志文件，历史轮转日志保留。",
      confirmLabel: "清空",
      cancelLabel: "取消",
    })
    if (!confirmed) return

    clearLog()
    refresh()
  }

  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={PAGE_FRAME}
      navigationTitle="设置"
      navigationBarTitleDisplayMode="inline"
      onAppear={refresh}
    >
      <ScrollView>
        <VStack
          alignment="leading"
          spacing={24}
          padding={{ horizontal: 16, top: 12, bottom: 32 }}
          frame={FILL_LEADING}
        >
          <VStack alignment="leading" spacing={8} frame={FILL_LEADING}>
            <SectionTitle text="日志" />

            <Card>
              <HStack
                spacing={12}
                alignment="center"
                padding={{ horizontal: 14, vertical: 12 }}
                frame={FILL_LEADING}
              >
                <RowIcon systemName="ladybug" brand />
                <VStack alignment="leading" spacing={2} frame={FILL_LEADING}>
                  <Text font="body">调试日志</Text>
                  <Text font="caption" foregroundStyle="secondaryLabel">
                    记录签名参数与取流细节
                  </Text>
                </VStack>

                <Toggle value={debugEnabled} onChanged={handleDebugChanged}>
                  <Text font="caption2">{""}</Text>
                </Toggle>
              </HStack>

              <Divider padding={{ leading: 50 }} />

              <HStack
                spacing={12}
                alignment="center"
                padding={{ horizontal: 14, vertical: 12 }}
                frame={FILL_LEADING}
              >
                <RowIcon systemName="doc.text" />
                <VStack alignment="leading" spacing={2} frame={FILL_LEADING}>
                  <Text font="body">当前日志</Text>
                  <Text font="caption" foregroundStyle="secondaryLabel">
                    {`${formatBytes(logSize)} · 常规日志始终记录`}
                  </Text>
                </VStack>
                <Button action={refresh} buttonStyle="borderless">
                  <Image
                    systemName="arrow.clockwise"
                    font="body"
                    foregroundStyle="secondaryLabel"
                    padding={6}
                  />
                </Button>
                <Button action={handleClear} buttonStyle="borderless" role="destructive">
                  <Image systemName="trash" font="body" padding={6} />
                </Button>
              </HStack>
            </Card>
          </VStack>

          <VStack alignment="leading" spacing={8} frame={FILL_LEADING}>
            <SectionTitle text="最近日志" />

            {logText ? (
              <VStack
                alignment="leading"
                padding={12}
                frame={{
                  maxWidth: "infinity",
                  minHeight: LOG_PREVIEW_HEIGHT,
                  maxHeight: LOG_PREVIEW_HEIGHT,
                  alignment: "topLeading",
                }}
                background="secondarySystemBackground"
                clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
              >
                <ScrollView>
                  <Text
                    font={11}
                    fontDesign="monospaced"
                    foregroundStyle="secondaryLabel"
                    multilineTextAlignment="leading"
                    frame={FILL_LEADING}
                  >
                    {logText}
                  </Text>
                </ScrollView>
              </VStack>
            ) : (
              <VStack
                alignment="center"
                spacing={8}
                frame={{ maxWidth: "infinity", minHeight: 140, alignment: "center" }}
                background="secondarySystemBackground"
                clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
              >
                <Image
                  systemName="doc.text.magnifyingglass"
                  font="title3"
                  foregroundStyle="tertiaryLabel"
                />
                <Text font="footnote" foregroundStyle="tertiaryLabel">
                  暂无日志
                </Text>
              </VStack>
            )}
          </VStack>
        </VStack>
      </ScrollView>
    </VStack>
  )
}
