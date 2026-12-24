import { useEffect, useMemo, useRef, useState } from "scripting"
import {
  buildReadableHtml,
  createRequestGuard,
  htmlToReadableText,
  selectVisibleAttachments,
  toAppError,
} from "../../common"
import type { AppError } from "../../common"
import { applyMailAction, fetchMessageDetail } from "../../core"
import type { EmailAccount, MailMessageDetail } from "../../core"
import { extractTasks, isAiConfigured, suggestReplies, summarizeMail } from "../../ai"
import type { AiTextResult, ExtractedTask, ReplySuggestion } from "../../ai"
import {
  bindSystemTranslationInstance,
  checkTranslationReadiness,
  createSystemTranslationInstance,
  translateMail,
} from "../../translation"
import type { MailTranslationResult, TranslationReadiness } from "../../translation"

export type MailViewMode = "html" | "text"

export type MailAiTask = "summary" | "translate" | "reply" | "tasks"

export type MailDetailState = {
  loading: boolean
  error: AppError | null
  mail: MailMessageDetail | null
  viewMode: MailViewMode
  activeTask: MailAiTask | null

  showingTranslation: boolean
  translatedSubject: string | null
  translatedText: string | null
}

export type AiGuardResult = "ready" | "notConfigured"

export type MailWebViewController = InstanceType<typeof WebViewController>

export type MailDetailController = {
  state: MailDetailState

  readableHtml: string | null
  plainText: string

  webViewController: MailWebViewController
  visibleAttachments: NonNullable<MailMessageDetail["attachments"]>
  canToggleViewMode: boolean

  hasTranslationCache: () => boolean
  reload: () => Promise<void>
  toggleViewMode: () => void
  toggleFlagged: () => Promise<AppError | null>
  deleteMail: () => Promise<AppError | null>
  checkAiReady: () => AiGuardResult

  checkTranslationReady: () => TranslationReadiness

  translationHost: Translation | null
  runSummary: () => Promise<{ result?: AiTextResult; error?: AppError }>
  runTranslation: () => Promise<{
    result?: MailTranslationResult
    error?: AppError

    cached?: boolean
  }>
  runReplySuggestions: () => Promise<{
    result?: ReplySuggestion[]
    error?: AppError
  }>
  runTaskExtraction: () => Promise<{
    result?: ExtractedTask[]
    error?: AppError
  }>
}

type MailDetailInput = {
  account: EmailAccount
  uid: number
  folder: string

  onMailChanged?: () => void
}

function createInitialState(): MailDetailState {
  return {
    loading: true,
    error: null,
    mail: null,
    viewMode: "html",
    activeTask: null,
    showingTranslation: false,
    translatedSubject: null,
    translatedText: null,
  }
}

export function useMailDetailController({
  account,
  uid,
  folder,
  onMailChanged,
}: MailDetailInput): MailDetailController {
  const [state, setState] = useState<MailDetailState>(createInitialState)

  const loadGuard = useMemo(() => createRequestGuard(), [])
  const aiGuard = useMemo(() => createRequestGuard(), [])

  const stateRef = useRef(state)
  stateRef.current = state

  const [webViewController] = useState(() => {
    const controller = new WebViewController()

    controller.shouldAllowRequest = async request => {
      const url = request.url
      if (!url || url === "about:blank" || url.startsWith("data:")) {
        return true
      }

      if (request.navigationType === "linkActivated") {
        try {
          await Safari.openURL(url)
        } catch (e) {
          console.warn("唤起浏览器打开链接失败:", e)
        }
        return false
      }

      return true
    }
    return controller
  })

  const translatedHtmlRef = useRef<string | null>(null)

  const [translationHost] = useState<Translation | null>(() =>
    createSystemTranslationInstance(),
  )

  const patch = (next: Partial<MailDetailState>) => {
    setState(prev => ({ ...prev, ...next }))
  }

  const loadMail = async () => {
    const token = loadGuard.issue()
    patch({ loading: true, error: null })

    const result = await fetchMessageDetail(account, uid, folder)
    if (!loadGuard.isCurrent(token)) return

    if (!result.ok) {
      patch({ loading: false, error: result.error })
      return
    }

    patch({ loading: false, mail: result.data, error: null })

    if (!result.data.seen) {
      const marked = await applyMailAction(
        account,
        { type: "markSeen", uids: [uid], seen: true },
        folder,
      )
      if (marked.ok && loadGuard.isCurrent(token)) {
        setState(prev =>
          prev.mail ? { ...prev, mail: { ...prev.mail, seen: true } } : prev,
        )
        onMailChanged?.()
      }
    }
  }

  useEffect(() => {
    loadGuard.invalidate()
    aiGuard.invalidate()
    translatedHtmlRef.current = null
    setState(createInitialState())
    loadMail()

    return () => {
      loadGuard.invalidate()
      aiGuard.invalidate()
    }
  }, [uid, folder, account.id])

  useEffect(() => {
    void webViewController
      .setSettings({
        showsVerticalScrollIndicator: false,
        showsHorizontalScrollIndicator: false,
      })
      .catch(error => {
        console.warn("配置 WebView 滚动指示器失败:", error)
      })

    return () => {
      webViewController.dispose()
    }
  }, [])

  useEffect(() => {
    bindSystemTranslationInstance(translationHost)
    return () => {
      bindSystemTranslationInstance(null)
    }
  }, [translationHost])

  const mail = state.mail

  const readableHtml = useMemo(() => {
    if (!mail?.html) return null

    const source =
      state.showingTranslation && translatedHtmlRef.current
        ? translatedHtmlRef.current
        : mail.html
    return buildReadableHtml(source, mail.attachments)
  }, [mail, state.showingTranslation, state.activeTask])

  const plainText = useMemo(() => {
    if (!mail) return ""
    if (state.showingTranslation && state.translatedText) {
      return state.translatedText
    }
    return mail.text?.trim() || (mail.html ? htmlToReadableText(mail.html) : "")
  }, [mail, state.showingTranslation, state.translatedText])

  const visibleAttachments = useMemo(
    () => selectVisibleAttachments(mail?.attachments),
    [mail],
  )

  useEffect(() => {
    if (!readableHtml) return
    webViewController.loadHTML(readableHtml)
  }, [readableHtml])

  const toggleViewMode = () => {
    setState(prev => ({
      ...prev,
      viewMode: prev.viewMode === "html" ? "text" : "html",
    }))
  }

  const toggleFlagged = async (): Promise<AppError | null> => {
    const current = stateRef.current.mail
    if (!current) return null

    const nextFlagged = !current.flagged
    patch({ mail: { ...current, flagged: nextFlagged } })

    const result = await applyMailAction(
      account,
      { type: "flag", uids: [uid], flagged: nextFlagged },
      folder,
    )
    if (!result.ok) {
      patch({ mail: { ...current, flagged: current.flagged } })
      return result.error
    }

    onMailChanged?.()
    return null
  }

  const deleteMail = async (): Promise<AppError | null> => {
    const result = await applyMailAction(
      account,
      { type: "delete", uids: [uid] },
      folder,
    )
    if (!result.ok) return result.error

    onMailChanged?.()
    return null
  }

  const checkAiReady = (): AiGuardResult =>
    isAiConfigured() ? "ready" : "notConfigured"

  const checkTranslationReady = (): TranslationReadiness => checkTranslationReadiness()

  const hasTranslationCache = (): boolean => {
    const current = stateRef.current
    return current.mail?.html
      ? translatedHtmlRef.current != null
      : current.translatedText != null
  }

  async function runAiTask<T>(
    task: MailAiTask,
    operation: (mail: MailMessageDetail) => Promise<T>,
    fallbackMessage: string,
  ): Promise<{ result?: T; error?: AppError }> {
    const current = stateRef.current.mail
    if (!current) return {}
    if (stateRef.current.activeTask != null) return {}

    const token = aiGuard.issue()
    patch({ activeTask: task })

    try {
      const result = await operation(current)
      if (!aiGuard.isCurrent(token)) return {}
      return { result }
    } catch (error: unknown) {
      if (!aiGuard.isCurrent(token)) return {}
      return { error: toAppError(error, fallbackMessage) }
    } finally {
      if (aiGuard.isCurrent(token)) {
        patch({ activeTask: null })
      }
    }
  }

  const runSummary = () =>
    runAiTask("summary", mailItem => summarizeMail(mailItem), "邮件总结失败")

  const runTranslation = async () => {
    const current = stateRef.current

    if (current.showingTranslation) {
      patch({ showingTranslation: false })
      return { cached: true }
    }

    if (hasTranslationCache()) {
      patch({ showingTranslation: true })
      return { cached: true }
    }

    const outcome = await runAiTask(
      "translate",
      mailItem => translateMail(mailItem),
      "邮件翻译失败",
    )
    if (outcome.result) {
      translatedHtmlRef.current = outcome.result.html ?? null
      patch({
        showingTranslation: true,
        translatedSubject: outcome.result.subject,
        translatedText: outcome.result.text ?? null,
      })
    }
    return outcome
  }

  const runReplySuggestions = () =>
    runAiTask("reply", mailItem => suggestReplies(mailItem), "回复建议生成失败")

  const runTaskExtraction = () =>
    runAiTask("tasks", mailItem => extractTasks(mailItem), "待办提取失败")

  return {
    state,
    readableHtml,
    plainText,
    webViewController,
    visibleAttachments,
    canToggleViewMode: Boolean(mail?.html),
    hasTranslationCache,
    reload: loadMail,
    toggleViewMode,
    toggleFlagged,
    deleteMail,
    checkAiReady,
    checkTranslationReady,
    translationHost,
    runSummary,
    runTranslation,
    runReplySuggestions,
    runTaskExtraction,
  }
}
