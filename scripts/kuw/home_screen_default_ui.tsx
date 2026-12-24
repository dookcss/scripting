import {
  Button,
  Image,
  ProgressView,
  Script,
  Spacer,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { bootstrapKuw } from "./src/app/bootstrap"
import { log } from "./src/core/logging/logger"
import { HomePage } from "./src/presentation/screens/home"
import { ACCENT } from "./src/presentation/theme/theme"

type BootState = "loading" | "ready" | "failed"

export default function HomeScreenDefaultUI() {
  const [state, setState] = useState<BootState>("loading")
  const [errorText, setErrorText] = useState("")
  const [retryTick, setRetryTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState("loading")
    setErrorText("")

    bootstrapKuw()
      .then(() => {
        if (cancelled) return
        log.info("home_screen", "bootstrap 完成，挂载 HomePage")
        setState("ready")
      })
      .catch((e: unknown) => {
        if (cancelled) return
        const msg = e instanceof Error ? e.message : String(e)
        log.error("home_screen", "bootstrap 失败:", msg)
        setErrorText(msg)
        setState("failed")
      })

    return () => {
      cancelled = true
    }
  }, [retryTick])

  if (state === "ready") {
    return <HomePage />
  }

  if (state === "failed") {
    return (
      <VStack spacing={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Spacer />
        <Image systemName="exclamationmark.triangle" font={40} foregroundStyle="secondaryLabel" />
        <Text font="headline">初始化失败</Text>
        <Text
          font="footnote"
          foregroundStyle="secondaryLabel"
          multilineTextAlignment="center"
          padding={{ horizontal: 32 }}
        >
          {errorText || "未知错误"}
        </Text>
        <Button
          title="重试"
          tint={ACCENT}
          buttonStyle="borderedProminent"
          action={() => setRetryTick((t) => t + 1)}
        />
        <Spacer />
      </VStack>
    )
  }

  return (
    <VStack spacing={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Spacer />
      <ProgressView progressViewStyle="circular" tint={ACCENT} />
      <Text font="footnote" foregroundStyle="secondaryLabel">
        正在加载…
      </Text>
      <Spacer />
    </VStack>
  )
}
