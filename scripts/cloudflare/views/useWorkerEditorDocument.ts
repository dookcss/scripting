import { useCallback, useEffect, useMemo, useRef, useState } from "scripting"
import { buildWorkerEditorHtml, EDITOR_EVENT, normalizeEditorSource } from "../core/workerEditorDocument"
import { getCodeLineCount } from "../core/codeRender"

const EDITOR_LOAD_TIMEOUT_MS = 8000
const EDITOR_COMMAND_TIMEOUT_MS = 3000

type EditorStats = { lineCount: number; charCount: number; hasChanges: boolean }
type EditorLoadState = "loading" | "ready" | "failed"
type DocumentCommand = "read" | "replace" | "preview" | "unlock" | "baseline" | "snapshot"

type EditorBridge = {
  controller: WebViewController
  stats: EditorStats
  loadState: EditorLoadState
  didRecover: boolean
  retry: () => void
  run: (command: DocumentCommand, args?: { source: string; expected?: string }) => Promise<unknown>
}

const COMMANDS: Record<DocumentCommand, string> = {
  read: "return window.workerEditor.read();",
  snapshot: "window.workerEditor.setReadOnly(true); return window.workerEditor.read();",
  replace: "return window.workerEditor.replace(source, expected);",
  preview: "return window.workerEditor.setReadOnly(true);",
  unlock: "return window.workerEditor.setReadOnly(false);",
  baseline: "return window.workerEditor.setBaseline(source);",
}

type EditorCheckpoint = EditorStats & { source?: string }

function isEditorCheckpoint(value: unknown): value is EditorCheckpoint {
  if (!value || typeof value !== "object") return false
  const stats = value as Partial<EditorCheckpoint>
  const validSource = stats.source === undefined
    || (typeof stats.source === "string" && stats.charCount === stats.source.length)
  return validSource
    && Number.isSafeInteger(stats.charCount) && (stats.charCount as number) >= 0
    && Number.isSafeInteger(stats.lineCount) && typeof stats.hasChanges === "boolean"
}

export function useWorkerEditorDocument(initialSource: string, isPreview: boolean): EditorBridge {
  const initial = useMemo(() => normalizeEditorSource(initialSource), [initialSource])
  const latestSource = useRef(initial)
  const baseline = useRef(initial)
  const preview = useRef(isPreview)
  preview.current = isPreview
  const [stats, setStats] = useState<EditorStats>(() => ({
    lineCount: getCodeLineCount(initial), charCount: initial.length, hasChanges: false,
  }))
  const [loadState, setLoadState] = useState<EditorLoadState>("loading")
  const [attempt, setAttempt] = useState(0)
  const controller = useMemo(() => new WebViewController({ ephemeral: true }), [attempt])
  const commandTimers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    let isActive = true
    let isReady = false
    setLoadState("loading")
    const timeout = setTimeout(() => {
      if (isActive && !isReady) setLoadState("failed")
    }, EDITOR_LOAD_TIMEOUT_MS)

    function updateStats(value: unknown) {
      if (!isActive || !isEditorCheckpoint(value)) return
      const { source, ...nextStats } = value
      if (typeof source === "string") latestSource.current = source
      clearTimeout(timeout)
      isReady = true
      setStats(prev =>
        prev.lineCount === nextStats.lineCount
        && prev.charCount === nextStats.charCount
        && prev.hasChanges === nextStats.hasChanges
          ? prev
          : nextStats
      )
      setLoadState(prev => (prev === "ready" ? prev : "ready"))
    }

    async function load() {
      try {
        const registering = controller.addScriptMessageHandler<unknown, null>(EDITOR_EVENT, value => {
          updateStats(value)
          return null
        })
        const loading = controller.loadHTML(buildWorkerEditorHtml(latestSource.current, {
          baseline: baseline.current, isReadOnly: preview.current,
        }))
        const [, loaded] = await Promise.all([registering, loading])
        if (!isActive) return
        if (!isReady) {
          if (!loaded || !await controller.callAsyncJavaScript<boolean>("return window.workerEditor.connect();")) {
            if (isActive && !isReady) setLoadState("failed")
          }
        }
        void controller.addEventListener("webContentProcessTerminated", () => {
          if (isActive) setLoadState("failed")
        }).catch(() => {
          if (isActive) console.warn("[WorkerEditor] 无法监听编辑器中断")
        })
      } catch {
        if (isActive && !isReady) setLoadState("failed")
      }
    }

    void load()
    return () => {
      isActive = false
      clearTimeout(timeout)
      commandTimers.current.forEach(timer => clearTimeout(timer))
      commandTimers.current.clear()
      controller.dispose()
    }
  }, [controller, initial])

  async function run(command: DocumentCommand, args?: { source: string; expected?: string }): Promise<unknown> {
    if (command === "baseline" && args) baseline.current = args.source
    const expiresAt = Date.now() + EDITOR_COMMAND_TIMEOUT_MS
    const body = `if (Date.now() >= expiresAt) throw new Error('编辑器响应超时'); ${COMMANDS[command]}`
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("编辑器响应超时")), EDITOR_COMMAND_TIMEOUT_MS)
      commandTimers.current.add(timer)
    })

    try {
      const value = await Promise.race([
        controller.callAsyncJavaScript<unknown>(body, { ...args, expiresAt }), deadline,
      ])
      if ((command === "snapshot" || command === "read") && typeof value === "string") latestSource.current = value
      return value
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
        commandTimers.current.delete(timer)
      }
    }
  }

  const retry = useCallback(() => setAttempt(current => current + 1), [])

  return { controller, stats, loadState, run, didRecover: attempt > 0, retry }
}
