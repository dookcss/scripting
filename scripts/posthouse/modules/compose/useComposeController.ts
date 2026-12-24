import { useEffect, useMemo, useRef, useState } from "scripting"
import {
  appendBlockSnippet,
  appendInlineSnippet,
  appendRecipientAddress,
  createRequestGuard,
  formatBytes,
  markdownToHtml,
  normalizeLineBreaks,
  parseRecipients,
  removeRecipientAddress,
  toAppError,
  validateRecipientList,
} from "../../common"
import type { AppError } from "../../common"
import {
  createDraftId,
  deleteDraft,
  findAccount,
  listAccounts,
  listRecentContacts,
  recordSentRecipients,
  resolveRelayChannel,
  saveDraft,
  sendMail,
} from "../../core"
import type {
  EmailAccount,
  RecentContact,
  RelayChannel,
  SendMailInput,
  StoredMailDraft,
} from "../../core"
import { isAiConfigured, rewriteDraft } from "../../ai"
import type { DraftRewriteMode } from "../../ai"
import type { ForwardedAttachmentSource } from "../mail-detail/replyDraftBuilder"
import {
  MAX_TOTAL_ATTACHMENT_BYTES,
  appendAttachments,
  appendPhotoAttachments,
  encodeAttachments,
  materializeForwardedAttachments,
  removeAttachmentAt,
  restoreAttachmentsFromDraft,
  toDraftAttachmentRecords,
  totalAttachmentBytes,
} from "./attachmentService"
import type { PendingAttachment } from "./attachmentService"

export type ComposeDraft = {
  to: string
  cc: string
  bcc: string
  subject: string
  body: string

  quotedText: string

  markdownEnabled: boolean

  includeSignature: boolean
}

export type ComposeInitialValues = {
  draftId?: string
  to?: string
  cc?: string
  bcc?: string
  subject?: string
  body?: string
  quotedText?: string
  markdownEnabled?: boolean
  includeSignature?: boolean
  inReplyTo?: string
  references?: string
  restoredAttachments?: PendingAttachment[]
  forwardedAttachments?: ForwardedAttachmentSource[]
}

export type ComposeSendOutcome =
  | { status: "sent" }
  | { status: "failed"; error: AppError }

export type ComposeSendStage = "encodingAttachments" | "sending"

type AiUndoSnapshot = {
  body: string
  markdownEnabled: boolean
  mode: DraftRewriteMode
}

export type ComposeController = {
  accounts: EmailAccount[]
  account: EmailAccount | null
  channel: RelayChannel
  draftId: string
  draft: ComposeDraft
  attachments: PendingAttachment[]
  totalAttachmentBytes: number
  totalAttachmentLabel: string
  attachmentOverLimit: boolean
  sending: boolean
  sendStage: ComposeSendStage | null
  aiMode: DraftRewriteMode | null
  aiBusy: boolean

  aiUndoSnapshot: AiUndoSnapshot | null

  ccBccExpanded: boolean

  quoteExpanded: boolean

  previewMode: boolean

  hasContent: boolean

  invalidRecipients: string[]

  canSend: boolean
  recentContacts: RecentContact[]
  draftRestoredAt: number | null
  lastSavedAt: number | null
  selectAccount: (accountId: string) => void
  toggleCcBcc: () => void
  toggleQuoteExpanded: () => void
  removeQuotedText: () => void
  setPreviewMode: (preview: boolean) => void
  updateField: <K extends keyof ComposeDraft>(
    field: K,
    value: ComposeDraft[K],
  ) => void
  addRecipientFromContact: (field: "to" | "cc" | "bcc", email: string) => void
  removeRecipient: (field: "to" | "cc" | "bcc", email: string) => void
  refreshContacts: (keyword?: string) => Promise<void>
  insertSnippet: (snippet: string, block: boolean) => void
  addFileAttachments: () => Promise<AppError | null>
  addPhotoAttachments: () => Promise<AppError | null>
  removeAttachment: (index: number) => void
  checkAiReady: () => boolean
  runAiRewrite: (mode: DraftRewriteMode) => Promise<{
    truncated?: boolean
    error?: AppError
  }>
  undoAiRewrite: () => void
  dismissAiUndoHint: () => void
  saveDraftNow: () => Promise<AppError | null>
  discardDraftNow: () => Promise<void>
  loadStoredDraft: (stored: StoredMailDraft) => void
  validateBeforeSend: () => string | null
  send: () => Promise<ComposeSendOutcome>
}

const AUTO_SAVE_DELAY_MS = 1200

function createDraft(initial: ComposeInitialValues): ComposeDraft {
  return {
    to: initial.to ?? "",
    cc: initial.cc ?? "",
    bcc: initial.bcc ?? "",
    subject: initial.subject ?? "",
    body: initial.body ?? "",
    quotedText: initial.quotedText ?? "",
    markdownEnabled: initial.markdownEnabled ?? false,
    includeSignature: initial.includeSignature ?? true,
  }
}

function hasSubstantialContent(
  draft: ComposeDraft,
  attachments: readonly PendingAttachment[],
): boolean {
  return Boolean(
    draft.to.trim() ||
      draft.cc.trim() ||
      draft.bcc.trim() ||
      draft.subject.trim() ||
      draft.body.trim() ||
      attachments.length > 0,
  )
}

function appendSignatureAndQuote(
  body: string,
  signature: string,
  quotedText: string,
): string {
  const parts: string[] = []
  const cleanBody = normalizeLineBreaks(body).trimEnd()
  if (cleanBody) parts.push(cleanBody)
  if (signature.trim()) parts.push(`--\n${signature.trim()}`)
  if (quotedText.trim()) parts.push(normalizeLineBreaks(quotedText).trim())
  return parts.join("\n\n")
}

export function useComposeController(
  initialAccountId: string,
  initial: ComposeInitialValues = {},
): ComposeController {
  const accounts = useMemo(() => listAccounts(), [])
  const [selectedAccountId, setSelectedAccountId] = useState(initialAccountId)
  const account = useMemo(
    () => findAccount(selectedAccountId) ?? accounts[0] ?? null,
    [selectedAccountId, accounts],
  )
  const channel: RelayChannel = account
    ? resolveRelayChannel(account)
    : "direct"

  const [draftId, setDraftId] = useState(() => initial.draftId || createDraftId())
  const [draft, setDraft] = useState<ComposeDraft>(() => createDraft(initial))
  const [attachments, setAttachments] = useState<PendingAttachment[]>(
    () => initial.restoredAttachments ?? [],
  )
  const [replyHeaders, setReplyHeaders] = useState(() => ({
    inReplyTo: initial.inReplyTo ?? "",
    references: initial.references ?? "",
  }))
  const [sending, setSending] = useState(false)
  const [sendStage, setSendStage] = useState<ComposeSendStage | null>(null)
  const [aiMode, setAiMode] = useState<DraftRewriteMode | null>(null)
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<AiUndoSnapshot | null>(null)
  const [ccBccExpanded, setCcBccExpanded] = useState(() =>
    Boolean(initial.cc?.trim() || initial.bcc?.trim()),
  )
  const [quoteExpanded, setQuoteExpanded] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)
  const [recentContacts, setRecentContacts] = useState<RecentContact[]>([])
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)

  const aiGuard = useMemo(() => createRequestGuard(), [])
  const draftIdRef = useRef(draftId)
  draftIdRef.current = draftId
  const draftRef = useRef(draft)
  draftRef.current = draft
  const attachmentsRef = useRef(attachments)
  attachmentsRef.current = attachments
  const replyHeadersRef = useRef(replyHeaders)
  replyHeadersRef.current = replyHeaders
  const accountRef = useRef(account)
  accountRef.current = account
  const sendingRef = useRef(false)
  const aiBusyRef = useRef(false)
  const sentSuccessRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void listRecentContacts("", 30)
      .then(list => {
        if (!cancelled && mountedRef.current) setRecentContacts(list)
      })
      .catch(error => {
        console.warn("[contacts] 读取最近联系人失败:", error)
      })

    if (initial.forwardedAttachments?.length) {
      void materializeForwardedAttachments(initial.forwardedAttachments)
        .then(items => {
          if (!cancelled && mountedRef.current && items.length > 0) {
            setAttachments(prev => [...prev, ...items])
          }
        })
        .catch(error => {
          console.warn("[compose] 载入转发附件失败:", error)
        })
    }

    return () => {
      cancelled = true
    }
  }, [])

  const persistDraftInternal = async (): Promise<void> => {
    const acc = accountRef.current
    if (!acc || sentSuccessRef.current) return
    const current = draftRef.current
    const currentAttachments = attachmentsRef.current
    if (!hasSubstantialContent(current, currentAttachments)) return

    const saved = await saveDraft({
      id: draftIdRef.current,
      accountId: acc.id,
      to: current.to,
      cc: current.cc,
      bcc: current.bcc,
      subject: current.subject,
      body: current.body,
      quotedText: current.quotedText,
      markdownEnabled: current.markdownEnabled,
      includeSignature: current.includeSignature,
      inReplyTo: replyHeadersRef.current.inReplyTo,
      references: replyHeadersRef.current.references,
      attachments: toDraftAttachmentRecords(currentAttachments),
    })
    if (mountedRef.current) {
      setLastSavedAt(saved.updatedAt)
    }
  }

  useEffect(() => {
    if (sentSuccessRef.current) return
    if (!hasSubstantialContent(draft, attachments)) return

    const timer = setTimeout(() => {
      void persistDraftInternal().catch(error => {
        console.warn("[draft] 自动保存草稿失败:", error)
      })
    }, AUTO_SAVE_DELAY_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [draft, attachments, selectedAccountId])

  const selectAccount = (accountId: string) => {
    if (sendingRef.current) return
    setSelectedAccountId(accountId)
  }

  const toggleCcBcc = () => setCcBccExpanded(prev => !prev)
  const toggleQuoteExpanded = () => setQuoteExpanded(prev => !prev)

  const removeQuotedText = () => {
    if (sendingRef.current) return
    setDraft(prev => ({ ...prev, quotedText: "" }))
  }

  function updateField<K extends keyof ComposeDraft>(
    field: K,
    value: ComposeDraft[K],
  ) {
    if (sendingRef.current) return
    setDraft(prev => ({ ...prev, [field]: value }))
  }

  const addRecipientFromContact = (field: "to" | "cc" | "bcc", email: string) => {
    if (sendingRef.current) return
    if (field === "cc" || field === "bcc") {
      setCcBccExpanded(true)
    }
    setDraft(prev => ({
      ...prev,
      [field]: appendRecipientAddress(prev[field], email),
    }))
  }

  const removeRecipient = (field: "to" | "cc" | "bcc", email: string) => {
    if (sendingRef.current) return
    setDraft(prev => ({
      ...prev,
      [field]: removeRecipientAddress(prev[field], email),
    }))
  }

  const refreshContacts = async (keyword = "") => {
    try {
      const list = await listRecentContacts(keyword, 30)
      if (mountedRef.current) setRecentContacts(list)
    } catch (error) {
      console.warn("[contacts] 刷新联系人失败:", error)
    }
  }

  const insertSnippet = (snippet: string, block: boolean) => {
    if (sendingRef.current) return
    setPreviewMode(false)
    setDraft(prev => ({
      ...prev,
      body: block
        ? appendBlockSnippet(prev.body, snippet)
        : appendInlineSnippet(prev.body, snippet),
    }))
  }

  const addFileAttachments = async (): Promise<AppError | null> => {
    if (sendingRef.current) {
      return { kind: "validation", message: "邮件正在发送，请稍候" }
    }
    try {
      const picked = await DocumentPicker.pickFiles({
        allowsMultipleSelection: true,
      })
      if (!picked?.length) return null
      const next = await appendAttachments(attachmentsRef.current, picked)
      setAttachments(next)
      return null
    } catch (error: unknown) {
      return toAppError(error, "添加文件附件失败")
    }
  }

  const addPhotoAttachments = async (): Promise<AppError | null> => {
    if (sendingRef.current) {
      return { kind: "validation", message: "邮件正在发送，请稍候" }
    }
    try {
      const images = await Photos.pickPhotos(9)
      if (!images?.length) return null
      const next = await appendPhotoAttachments(attachmentsRef.current, images)
      setAttachments(next)
      return null
    } catch (error: unknown) {
      return toAppError(error, "添加照片附件失败")
    }
  }

  const removeAttachment = (index: number) => {
    if (sendingRef.current) return
    setAttachments(prev => removeAttachmentAt(prev, index))
  }

  const checkAiReady = () => isAiConfigured()

  const runAiRewrite = async (mode: DraftRewriteMode) => {
    if (sendingRef.current) {
      return {
        error: {
          kind: "validation" as const,
          message: "邮件正在发送，请稍候",
        },
      }
    }
    if (aiBusyRef.current) return {}

    const source = draftRef.current.body
    const previousMarkdown = draftRef.current.markdownEnabled
    if (!source.trim() && mode !== "continue") {
      return {
        error: {
          kind: "validation" as const,
          message: "请先输入需要处理的邮件正文",
        },
      }
    }

    aiBusyRef.current = true
    const token = aiGuard.issue()
    setAiMode(mode)

    try {
      const result = await rewriteDraft(source, mode)
      if (!aiGuard.isCurrent(token)) return {}

      setAiUndoSnapshot({
        body: source,
        markdownEnabled: previousMarkdown,
        mode,
      })
      setDraft(prev => ({
        ...prev,
        body: normalizeLineBreaks(result.text),
        markdownEnabled: true,
      }))
      return { truncated: result.truncated }
    } catch (error: unknown) {
      if (!aiGuard.isCurrent(token)) return {}
      return { error: toAppError(error, "AI 处理失败") }
    } finally {
      aiBusyRef.current = false
      if (aiGuard.isCurrent(token)) {
        setAiMode(null)
      }
    }
  }

  const undoAiRewrite = () => {
    if (!aiUndoSnapshot || sendingRef.current) return
    setDraft(prev => ({
      ...prev,
      body: aiUndoSnapshot.body,
      markdownEnabled: aiUndoSnapshot.markdownEnabled,
    }))
    setAiUndoSnapshot(null)
  }

  const dismissAiUndoHint = () => setAiUndoSnapshot(null)

  const saveDraftNow = async (): Promise<AppError | null> => {
    try {
      await persistDraftInternal()
      return null
    } catch (error: unknown) {
      return toAppError(error, "保存草稿失败")
    }
  }

  const discardDraftNow = async (): Promise<void> => {
    sentSuccessRef.current = true
    try {
      await deleteDraft(draftIdRef.current)
    } catch (error) {
      console.warn("[draft] 删除草稿失败:", error)
    }
  }

  const loadStoredDraft = (stored: StoredMailDraft) => {
    if (sendingRef.current) return
    setDraftId(stored.id)
    if (stored.accountId && findAccount(stored.accountId)) {
      setSelectedAccountId(stored.accountId)
    }
    setDraft({
      to: stored.to,
      cc: stored.cc,
      bcc: stored.bcc,
      subject: stored.subject,
      body: stored.body,
      quotedText: stored.quotedText,
      markdownEnabled: stored.markdownEnabled,
      includeSignature: stored.includeSignature,
    })
    setReplyHeaders({
      inReplyTo: stored.inReplyTo,
      references: stored.references,
    })
    setAttachments(restoreAttachmentsFromDraft(stored.attachments))
    setCcBccExpanded(Boolean(stored.cc.trim() || stored.bcc.trim()))
    setPreviewMode(false)
    setAiUndoSnapshot(null)
    setDraftRestoredAt(Date.now())
    setLastSavedAt(stored.updatedAt)
  }

  const toValidation = useMemo(() => validateRecipientList(draft.to), [draft.to])
  const ccValidation = useMemo(() => validateRecipientList(draft.cc), [draft.cc])
  const bccValidation = useMemo(() => validateRecipientList(draft.bcc), [draft.bcc])
  const invalidRecipients = useMemo(
    () => [...toValidation.invalid, ...ccValidation.invalid, ...bccValidation.invalid],
    [toValidation.invalid, ccValidation.invalid, bccValidation.invalid],
  )

  const attachmentBytes = useMemo(
    () => totalAttachmentBytes(attachments),
    [attachments],
  )
  const totalAttachmentLabel = useMemo(
    () => formatBytes(attachmentBytes),
    [attachmentBytes],
  )
  const attachmentOverLimit = attachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES

  const validateBeforeSend = (): string | null => {
    if (!account) return "未选定发件账号"
    const current = draftRef.current
    const toCheck = validateRecipientList(current.to)
    if (toCheck.valid.length === 0 && toCheck.invalid.length === 0) {
      return "请填写至少一个收件人邮箱地址"
    }
    const ccCheck = validateRecipientList(current.cc)
    const bccCheck = validateRecipientList(current.bcc)
    const allInvalid = [...toCheck.invalid, ...ccCheck.invalid, ...bccCheck.invalid]
    if (allInvalid.length > 0) {
      return `以下邮箱格式有误，请检查：${allInvalid.join("、")}`
    }
    if (!current.subject.trim()) {
      return "请填写邮件主题"
    }
    if (!current.body.trim() && !current.quotedText.trim()) {
      return "请填写邮件正文"
    }
    if (totalAttachmentBytes(attachmentsRef.current) > MAX_TOTAL_ATTACHMENT_BYTES) {
      return `附件总大小超过 ${formatBytes(MAX_TOTAL_ATTACHMENT_BYTES)} 上限，请适当删减`
    }
    return null
  }

  const buildSendInput = (
    current: ComposeDraft,
    currentAccount: EmailAccount,
    encoded: SendMailInput["attachments"],
  ): SendMailInput => {
    const signature = current.includeSignature
      ? currentAccount.signature ?? ""
      : ""
    const fullText = appendSignatureAndQuote(
      current.body,
      signature,
      current.quotedText,
    )

    const input: SendMailInput = {
      to: parseRecipients(current.to),
      subject: current.subject.trim(),
      text: fullText,
      attachments: encoded,
      inReplyTo: replyHeadersRef.current.inReplyTo || undefined,
      references: replyHeadersRef.current.references || undefined,
    }

    if (current.markdownEnabled) {
      input.html = markdownToHtml(fullText)
    }

    const cc = parseRecipients(current.cc)
    if (cc.length) input.cc = cc

    const bcc = parseRecipients(current.bcc)
    if (bcc.length) input.bcc = bcc

    return input
  }

  const send = async (): Promise<ComposeSendOutcome> => {
    const currentAccount = accountRef.current
    if (!currentAccount) {
      return {
        status: "failed",
        error: { kind: "validation", message: "未选定发件账号" },
      }
    }
    if (sendingRef.current) {
      return {
        status: "failed",
        error: { kind: "validation", message: "正在发送，请稍候" },
      }
    }

    const checkError = validateBeforeSend()
    if (checkError) {
      return {
        status: "failed",
        error: { kind: "validation", message: checkError },
      }
    }

    const current = draftRef.current
    sendingRef.current = true
    setSending(true)
    setSendStage(attachmentsRef.current.length > 0 ? "encodingAttachments" : "sending")

    try {
      const encoded = await encodeAttachments(attachmentsRef.current)
      if (!encoded.ok) {
        return { status: "failed", error: encoded.error }
      }

      setSendStage("sending")
      const sendPayload = buildSendInput(current, currentAccount, encoded.data)
      const result = await sendMail(currentAccount, sendPayload)
      if (!result.ok) {
        return { status: "failed", error: result.error }
      }

      sentSuccessRef.current = true
      await Promise.allSettled([
        deleteDraft(draftIdRef.current),
        recordSentRecipients(
          [
            ...(sendPayload.to ?? []),
            ...(sendPayload.cc ?? []),
            ...(sendPayload.bcc ?? []),
          ],
          currentAccount.email,
        ),
      ])
      return { status: "sent" }
    } finally {
      sendingRef.current = false
      if (mountedRef.current) {
        setSending(false)
        setSendStage(null)
      }
    }
  }

  const canSend = Boolean(
    account &&
      !sending &&
      toValidation.valid.length > 0 &&
      invalidRecipients.length === 0 &&
      draft.subject.trim() &&
      (draft.body.trim() || draft.quotedText.trim()) &&
      !attachmentOverLimit,
  )

  return {
    accounts,
    account,
    channel,
    draftId,
    draft,
    attachments,
    totalAttachmentBytes: attachmentBytes,
    totalAttachmentLabel,
    attachmentOverLimit,
    sending,
    sendStage,
    aiMode,
    aiBusy: aiMode !== null,
    aiUndoSnapshot,
    ccBccExpanded,
    quoteExpanded,
    previewMode,
    hasContent: hasSubstantialContent(draft, attachments),
    invalidRecipients,
    canSend,
    recentContacts,
    draftRestoredAt,
    lastSavedAt,
    selectAccount,
    toggleCcBcc,
    toggleQuoteExpanded,
    removeQuotedText,
    setPreviewMode,
    updateField,
    addRecipientFromContact,
    removeRecipient,
    refreshContacts,
    insertSnippet,
    addFileAttachments,
    addPhotoAttachments,
    removeAttachment,
    checkAiReady,
    runAiRewrite,
    undoAiRewrite,
    dismissAiUndoHint,
    saveDraftNow,
    discardDraftNow,
    loadStoredDraft,
    validateBeforeSend,
    send,
  }
}
