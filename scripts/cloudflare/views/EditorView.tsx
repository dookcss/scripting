import {
  Button, Navigation, NavigationStack, Text, VStack, WebView, ZStack,
  useRef, useState, type VirtualNode,
} from "scripting"
import { SOURCE_PAGE_BACKGROUND } from "../core/codeRender"
import { BRAND_DARK, TEXT_MUTED, TEXT_PRIMARY } from "../core/theme"
import { normalizeEditorSource } from "../core/workerEditorDocument"
import { editorFileBar, editorStatusBar, type EditorNotice } from "./WorkerEditorChrome"
import { useWorkerEditorDocument } from "./useWorkerEditorDocument"

type EditorViewProps = {
  workerName: string
  currentScript: string
  mainModule?: string
  deploymentRestriction?: string
  onDeploy: (source: string) => Promise<void>
}

type EditorSession = ReturnType<typeof useEditorSession>

type EditActions = Pick<EditorViewProps, "currentScript" | "workerName" | "onDeploy" | "deploymentRestriction">

function useEditorSession(props: EditActions) {
  const dismiss = Navigation.useDismiss()
  const [isPreview, setIsPreview] = useState(false)
  const editor = useWorkerEditorDocument(props.currentScript, isPreview)
  const [isDeploying, setIsDeploying] = useState(false)
  const [notice, setNotice] = useState<EditorNotice | null>(null)
  const isBusy = useRef(false)
  const baseline = useRef(normalizeEditorSource(props.currentScript))

  async function readSource(command: "read" | "snapshot" = "read"): Promise<string> {
    const result = await editor.run(command)
    if (typeof result !== "string") throw new Error("未能读取当前源码")
    return result
  }

  async function runAction(action: () => Promise<void>) {
    if (isBusy.current) return
    isBusy.current = true
    try {
      await action()
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "操作未完成，请重试" })
    } finally {
      isBusy.current = false
    }
  }

  function togglePreview() {
    if (editor.loadState !== "ready") return
    void runAction(async () => {
      await editor.run(isPreview ? "unlock" : "preview")
      setIsPreview(!isPreview)
    })
  }

  function paste() {
    if (editor.loadState !== "ready") return
    void runAction(async () => {
      const previous = await readSource()
      const text = await Pasteboard.getString()
      if (!text) throw new Error("剪贴板没有可用的文本")
      if (previous && !(await Dialog.confirm({
        title: "替换整份源码？",
        message: "剪贴板文本会替换当前编辑稿，不会立即部署。",
        confirmLabel: "替换", cancelLabel: "取消",
      }))) return
      const replaced = await editor.run("replace", { source: text, expected: previous })
      if (replaced !== true) throw new Error("源码已变化，请重新确认替换")
      await editor.run("unlock")
      setIsPreview(false)
      setNotice({ tone: "info", text: "已替换为剪贴板文本" })
    })
  }

  function copy() {
    if (editor.loadState !== "ready") return
    void runAction(async () => {
      const source = await readSource()
      if (!source) throw new Error("没有可复制的源码")
      await Pasteboard.setItems([{ "public.plain-text": source } as Pasteboard.Item], { localOnly: true })
      setNotice({ tone: "success", text: "源码已复制" })
    })
  }

  function deploy() {
    if (editor.loadState !== "ready" || props.deploymentRestriction) return
    void runAction(async () => {
      try {
        const source = await readSource("snapshot")
        if (!source.trim()) throw new Error("源码不能为空")
        if (source === baseline.current) {
          setNotice({ tone: "info", text: "没有需要部署的修改" })
          return
        }
        const confirmed = await Dialog.confirm({
          title: "部署这次修改？",
          message: `将更新「${props.workerName}」的线上源码。`,
          confirmLabel: "部署", cancelLabel: "取消",
        })
        if (!confirmed) return

        setIsDeploying(true)
        setNotice(null)
        try {
          await props.onDeploy(source)
        } catch (error) {
          throw new Error(`部署失败：${error instanceof Error ? error.message : "请重试"}`)
        }
        baseline.current = source
        setNotice({ tone: "success", text: "源码已提交到 Cloudflare" })
        try {
          await editor.run("baseline", { source })
        } catch {
          setNotice({ tone: "info", text: "源码已提交，但编辑状态未同步。建议关闭后重新打开。" })
        }
      } finally {
        setIsDeploying(false)
        if (!isPreview) {
          try {
            await editor.run("unlock")
          } catch {
            setIsPreview(true)
          }
        }
      }
    })
  }

  function close() {
    void runAction(async () => {
      let hasChanges = editor.stats.hasChanges
      let needsUnlock = false
      if (editor.loadState === "ready") {
        needsUnlock = !isPreview
        try {
          hasChanges = await readSource("snapshot") !== baseline.current
        } catch {
          hasChanges = true
        }
      }
      if (hasChanges && !(await Dialog.confirm({
        title: "放弃未部署的修改？",
        message: "关闭后，本次编辑稿不会保留。",
        confirmLabel: "放弃修改", cancelLabel: "继续编辑",
      }))) {
        if (needsUnlock) {
          try {
            await editor.run("unlock")
          } catch {
            setIsPreview(true)
          }
        }
        return
      }
      dismiss()
    })
  }

  return { editor, isPreview, isDeploying, notice, close, deploy, togglePreview, paste, copy }
}

function EditorSurface(props: {
  controller: WebViewController
  loadState: EditorSession["editor"]["loadState"]
  retry: () => void
}): VirtualNode {
  const { controller, loadState, retry } = props
  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={SOURCE_PAGE_BACKGROUND}>
      <WebView controller={controller} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
      {loadState === "failed" ? (
        <VStack spacing={12} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={SOURCE_PAGE_BACKGROUND}>
          <Text foregroundStyle={TEXT_MUTED}>编辑器已中断</Text>
          <Button title="恢复编辑" action={retry} />
        </VStack>
      ) : null}
    </ZStack>
  )
}

export function EditorView(props: EditorViewProps): VirtualNode {
  const session = useEditorSession(props)
  const { editor, isPreview, isDeploying } = session
  const status = isDeploying ? "正在部署…"
    : editor.loadState === "loading" ? "载入源码…"
    : editor.loadState === "failed" ? "编辑器已中断"
    : isPreview ? "只读预览"
    : editor.stats.hasChanges ? "未部署的修改" : "无未部署修改"
  const restriction = props.deploymentRestriction
  const isDeployAvailable = editor.loadState === "ready" && !restriction && !isDeploying

  return (
    <NavigationStack>
      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        background={SOURCE_PAGE_BACKGROUND}
        navigationTitle={props.workerName}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="关闭" tint={TEXT_PRIMARY} action={session.close} />,
          topBarTrailing: isDeployAvailable
            ? <Button title="部署" tint={BRAND_DARK} action={session.deploy} />
            : <Text font={14} foregroundStyle={TEXT_MUTED}>{isDeploying ? "部署中…" : "部署"}</Text>,
        }}
      >
        {editorFileBar({
          fileName: props.mainModule ?? "Worker 源码", isPreview,
          onTogglePreview: session.togglePreview, onPaste: session.paste, onCopy: session.copy,
        })}
        <EditorSurface
          controller={editor.controller}
          loadState={editor.loadState}
          retry={editor.retry}
        />
        {editorStatusBar({
          status, ...editor.stats,
          notice: session.notice ?? (restriction ? { tone: "info", text: restriction }
            : editor.didRecover ? { tone: "info", text: "已恢复最近同步的编辑稿" } : null),
        })}
      </VStack>
    </NavigationStack>
  )
}
