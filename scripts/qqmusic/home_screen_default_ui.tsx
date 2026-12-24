import {
  AppEvents,
  Button,
  HStack,
  Image,
  ProgressView,
  RoundedRectangle,
  Script,
  Text,
  VStack,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { ScenePhase } from "scripting"
import { startAppInstance, stopAppInstance } from "./core/app-lifecycle"
import { createLogger } from "./core/logger"
import { RootView } from "./views/RootView"
import { AppIcon } from "./views/AppIcon"
import { ACCENT, applyProminentButtonModifiers } from "./views/ui"

const log = createLogger("home")

export default function HomeScreenView() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [visible, setVisible] = useState(true)
  const [foreground, setForeground] = useState(true)
  const [activation, setActivation] = useState(0)
  const selectedRef = useRef(true)
  const lastActivationAtRef = useRef(0)

  const bumpActivation = () => {
    const now = Date.now()
    if (now - lastActivationAtRef.current < 300) return
    lastActivationAtRef.current = now
    setActivation(value => value + 1)
  }

  useEffect(() => {
    setReady(false)
    setError(null)
    try {
      startAppInstance()
      setReady(true)
    } catch (failure) {
      log.event("error", "home.start_failed", { error: failure })
      setError(failure instanceof Error ? failure.message : "首页初始化失败，请重试")
    }
    return () => stopAppInstance()
  }, [reloadToken])

  useEffect(() => {
    let mounted = true
    const offHome = Script.onHomeTabEvent(event => {
      if (!mounted) return
      selectedRef.current = event !== "deselected"
      setVisible(prev => (prev === selectedRef.current ? prev : selectedRef.current))
      if (event !== "deselected") bumpActivation()
    })
    const onScene = (phase: ScenePhase) => {
      if (!mounted) return
      const nextForeground = phase === "active"
      setForeground(prev => (prev === nextForeground ? prev : nextForeground))
      if (nextForeground && selectedRef.current) bumpActivation()
    }
    AppEvents.scenePhase.addListener(onScene)
    return () => {
      mounted = false
      offHome()
      AppEvents.scenePhase.removeListener(onScene)
    }
  }, [])

  if (ready) return <RootView mode="home" active={visible && foreground} activation={activation} />

  if (error) {
    return (
      <VStack
        spacing={20}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .padding(24)
          .background("systemBackground")}
      >
        <VStack
          spacing={12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity" })
            .padding(20)
            .background(
              <RoundedRectangle
                cornerRadius={18}
                style="continuous"
                modifiers={modifiers().foregroundStyle("secondarySystemBackground")}
              />,
            )}
        >
          <Image systemName="exclamationmark.triangle.fill" font="largeTitle" foregroundStyle="systemOrange" />
          <Text font="headline" foregroundStyle="label">
            QQ音乐暂时无法启动
          </Text>
          <Text font="subheadline" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
            {error}
          </Text>
        </VStack>
        <Button
          action={() => setReloadToken(value => value + 1)}
          modifiers={applyProminentButtonModifiers(modifiers()).tint(ACCENT)}
        >
          <HStack spacing={6} modifiers={modifiers().padding({ horizontal: 20, vertical: 6 })}>
            <Image systemName="arrow.clockwise" font="subheadline" />
            <Text font="subheadline" bold>
              重试
            </Text>
          </HStack>
        </Button>
      </VStack>
    )
  }

  return (
    <VStack
      spacing={14}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", maxHeight: "infinity" })
        .padding(24)
        .background("systemBackground")}
    >
      <AppIcon size={64} />
      <ProgressView progressViewStyle="circular" />
      <Text font="subheadline" foregroundStyle="secondaryLabel">
        正在准备 QQ音乐…
      </Text>
    </VStack>
  )
}
