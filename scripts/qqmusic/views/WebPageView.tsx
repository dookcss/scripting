import {
  Button,
  HStack,
  Image,
  Navigation,
  ProgressView,
  Spacer,
  Text,
  VStack,
  WebView,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { createLogger } from "../core/logger"
import { ACCENT } from "./ui"

const log = createLogger("webpage")

export function WebPageView({
  url,
  title,
  userAgent,
}: {
  url: string
  title?: string
  userAgent?: string
}) {
  const dismiss = Navigation.useDismiss()
  const [controller, setController] = useState<WebViewController | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    const created = new WebViewController({ ephemeral: false })
    setController(created)

    async function load(): Promise<void> {
      if (userAgent) {
        try {
          created.setCustomUserAgent(userAgent)
          await created.setSettings({ customUserAgent: userAgent })
        } catch (error) {

          log.warn(`自定义 UA 设置失败，按默认 UA 打开：${String(error)}`)
        }
      }

      if (!aliveRef.current) return
      await created.loadURL(url)
      if (!aliveRef.current) return
      log.info(`活动页已提交加载：${title || ""}`)
    }

    load().catch(error => {
      if (!aliveRef.current) return
      const message = error instanceof Error ? error.message : String(error)
      log.warn(`活动页加载失败：${message}`)
      setFailed(message)
    })

    return () => {
      aliveRef.current = false
      created.dispose()
    }
  }, [url, userAgent])

  return (
    <VStack
      spacing={0}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", maxHeight: "infinity" })
        .background("systemBackground")}
    >
      <HStack
        spacing={10}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity" })
          .padding({ horizontal: 16, vertical: 10 })}
      >
        <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
          {title || "活动页"}
        </Text>
        <Spacer />
        <Button
          action={() => dismiss()}
          modifiers={modifiers().buttonStyle("plain")}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 30, height: 30 })
              .background(<CircleBackground />)
              .contentShape("circle")}
          >
            <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
          </HStack>
        </Button>
      </HStack>

      {failed ? (
        <VStack spacing={10} modifiers={modifiers().padding(24)}>
          <Image systemName="wifi.exclamationmark" font="largeTitle" foregroundStyle="tertiaryLabel" />
          <Text font="subheadline" foregroundStyle="secondaryLabel">
            页面打不开
          </Text>
          <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={3}>
            {failed}
          </Text>
          <Button title="关闭" action={() => dismiss()} />
        </VStack>
      ) : controller ? (
        <VStack
          modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
        >
          <WebView
            controller={controller}
            modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
          />
        </VStack>
      ) : (
        <HStack modifiers={modifiers().padding(24)}>
          <ProgressView progressViewStyle="circular" />
        </HStack>
      )}
    </VStack>
  )
}

function CircleBackground() {
  return (
    <HStack
      modifiers={modifiers()
        .frame({ width: 30, height: 30 })
        .background("tertiarySystemBackground")
        .clipShape("circle")}
    />
  )
}
