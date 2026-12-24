import {
  Button,
  ProgressView,
  Script,
  Text,
  VStack,
  WebView,
  type VirtualNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import {
  EDITOR_WRAP_STORAGE_KEY,
  GRAY,
  GREEN,
  LEGACY_EDITOR_WRAP_STORAGE_KEY,
  RED,
} from "../utils/constants"
import { detectCodeLang, errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"
import { ensureCmCache, isCmCacheValid } from "../utils/cmCache"

function loadWordWrap(): boolean {
  const current = Storage.get<boolean>(EDITOR_WRAP_STORAGE_KEY)
  if (current !== null && current !== undefined) return !!current
  const legacy = Storage.get<boolean>(LEGACY_EDITOR_WRAP_STORAGE_KEY)
  if (legacy !== null && legacy !== undefined) {
    Storage.set(EDITOR_WRAP_STORAGE_KEY, !!legacy)
    Storage.remove(LEGACY_EDITOR_WRAP_STORAGE_KEY)
    return !!legacy
  }
  return true
}

function safeJsonForScript(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
}

export function CodeEditorPage(props: {
  title: string
  filename: string
  loadContent: () => Promise<string>
  saveContent: (content: string) => Promise<void>
  savedMessage?: string
}): VirtualNode {
  const controller = useMemo(() => new WebViewController({ ephemeral: true }), [])
  const bridgeRef = useRef(false)
  const mountedRef = useRef(true)
  const startedRef = useRef(false)
  const loadVersionRef = useRef(0)
  const baselineRef = useRef("")
  const contentRef = useRef("")

  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [firstDownload, setFirstDownload] = useState(false)
  const [wrap, setWrap] = useState<boolean>(loadWordWrap)
  const wrapRef = useRef(wrap)
  wrapRef.current = wrap

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      loadVersionRef.current += 1
      try {
        void controller.evaluateJavaScript("window.CMEditor && window.CMEditor.dispose()")
      } catch {}
      try {
        controller.dispose()
      } catch {}
    }
  }, [controller])

  async function ensureBridge() {
    if (bridgeRef.current) return
    await controller.addScriptMessageHandler("editor", (msg: unknown) => {
      if (!mountedRef.current) return
      const payload = msg as { type?: string; content?: string; wrap?: boolean } | null
      if (!payload?.type) return

      if (payload.type === "contentChanged" && typeof payload.content === "string") {
        contentRef.current = payload.content
        setDirty(payload.content !== baselineRef.current)
      } else if (payload.type === "wrapChanged" && typeof payload.wrap === "boolean") {
        wrapRef.current = payload.wrap
        setWrap(payload.wrap)
        Storage.set(EDITOR_WRAP_STORAGE_KEY, payload.wrap)
      }
    })
    bridgeRef.current = true
  }

  async function reload() {
    const version = ++loadVersionRef.current
    const isActive = () => mountedRef.current && loadVersionRef.current === version

    setLoading(true)
    setReady(false)
    setError("")
    setFirstDownload(false)

    try {
      await ensureBridge()
      if (!isActive()) return

      const cacheValid = await isCmCacheValid()
      if (!isActive()) return
      if (!cacheValid) {
        setFirstDownload(true)
        await ensureCmCache()
        if (!isActive()) return
      }

      const content = await props.loadContent()
      if (!isActive()) return
      baselineRef.current = content
      contentRef.current = content

      const htmlPath = `${Script.directory}/assets/codemirror.html`
      const loaded = await controller.loadFile(htmlPath, `${Script.directory}/assets`)
      if (!isActive()) return
      if (!loaded) throw new Error("编辑器页面加载失败")

      await waitForEditorReady(controller, 15_000, isActive)
      if (!isActive()) return

      const lang = detectCodeLang(props.filename)
      await controller.evaluateJavaScript(
        `window.CMEditor.init({ content: ${safeJsonForScript(content)}, lang: ${JSON.stringify(lang)}, wrap: ${wrapRef.current} })`,
      )
      if (!isActive()) return

      setDirty(false)
      setReady(true)
    } catch (e) {
      if (!isActive()) return
      setError(errMsg(e))
    } finally {
      if (isActive()) setLoading(false)
    }
  }

  async function save() {
    if (busy || loading || !ready) return
    tapFeedback()
    setBusy(true)
    try {
      const content = await controller.evaluateJavaScript<string>(
        "return window.CMEditor.getContent()",
      )
      if (!mountedRef.current) return
      if (typeof content !== "string") {
        throw new Error("无法读取编辑器内容")
      }
      if (content === baselineRef.current) {
        setDirty(false)
        return
      }
      await props.saveContent(content)
      if (!mountedRef.current) return
      baselineRef.current = content
      contentRef.current = content
      setDirty(false)
      HapticFeedback.notificationSuccess()
      await Dialog.alert({
        title: "保存成功",
        message: props.savedMessage ?? `${props.title} 已更新。`,
      })
    } catch (e) {
      if (!mountedRef.current) return
      HapticFeedback.notificationError()
      await Dialog.alert({ title: "保存失败", message: errMsg(e) })
    } finally {
      if (mountedRef.current) setBusy(false)
    }
  }

  function onAppear() {
    if (startedRef.current) return
    startedRef.current = true
    void reload()
  }

  return (
    <VStack
      spacing={0}
      navigationTitle={props.title}
      navigationBarTitleDisplayMode="inline"
      onAppear={onAppear}
      toolbar={{
        confirmationAction: (
          <Button
            title={busy ? "保存中" : "保存"}
            foregroundStyle={dirty && ready ? GREEN : GRAY}
            action={() => void save()}
          />
        ),
      }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      {loading ? (
        <VStack spacing={10} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ProgressView />
          <Text foregroundStyle={GRAY}>
            {firstDownload ? "首次使用，正在下载编辑器组件…" : "正在加载代码编辑器…"}
          </Text>
        </VStack>
      ) : null}

      {error && !loading ? (
        <VStack spacing={12} padding={24} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button
            title="重试"
            foregroundStyle={GREEN}
            action={() => {
              tapFeedback()
              void reload()
            }}
          />
        </VStack>
      ) : null}

      <WebView
        controller={controller}
        frame={
          ready && !loading && !error
            ? { maxWidth: "infinity", maxHeight: "infinity" }
            : { width: 1, height: 1 }
        }
      />
    </VStack>
  )
}

async function waitForEditorReady(
  controller: WebViewController,
  timeoutMs: number,
  isActive: () => boolean,
): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (!isActive()) return
    try {
      const ok = await controller.evaluateJavaScript<boolean>(
        "return typeof window.CMEditor !== 'undefined'",
      )
      if (ok) return
    } catch {}
    await sleep(200)
  }
  throw new Error("编辑器模块加载超时，请检查网络连接")
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
