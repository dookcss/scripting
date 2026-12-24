import { useEffect, useMemo, useRef, useState } from "scripting"
import {
  createRequestGuard,
  fail,
  ok,
  resolveFolderRole,
  selectVisibleAttachments,
  toAppError,
} from "../../common"
import type { AppError, AppResult } from "../../common"
import {
  collectMessageThreadIds,
  collectParticipantEmails,
  createThreadMessageItem,
  extractQuotedThreadFallbacks,
  fetchFolders,
  fetchMessageDetail,
  fetchMessages,
  isDetailRelatedToThread,
  isSummaryCandidateForThread,
  normalizeMailSubject,
  persistMailAttachmentsToDisk,
  readThreadCache,
  recordSentRecipients,
  resolveQuickReplyTarget,
  sendMail,
  sortAndDedupeThreadItems,
  writeThreadCache,
} from "../../core"
import type {
  CachedThreadEntry,
  EmailAccount,
  MailMessageDetail,
  MailMessageSummary,
  SendMailInput,
  ThreadMessageItem,
} from "../../core"
import { buildReplyDraft } from "./replyDraftBuilder"

export type DetailDisplayMode = "single" | "thread"

export type MailThreadState = {
  items: ThreadMessageItem[]
  syncing: boolean
  hasThread: boolean
  displayMode: DetailDisplayMode
  quickReplyText: string
  sending: boolean
  sendError: AppError | null
}

export type MailThreadController = {
  state: MailThreadState
  canSwitchDisplayMode: boolean
  setDisplayMode: (mode: DetailDisplayMode) => void
  toggleDisplayMode: () => void
  setQuickReplyText: (text: string) => void
  sendQuickReply: () => Promise<AppError | null>
  retryFailedReply: (localId: string) => Promise<AppError | null>
  refreshThread: () => Promise<void>
  loadItemDetail: (item: ThreadMessageItem) => Promise<AppResult<MailMessageDetail>>
  buildExpandedReplyDraft: () => ReturnType<typeof buildReplyDraft> | null
}

type MailThreadInput = {
  account: EmailAccount
  anchorMail: MailMessageDetail | null
  anchorFolder: string
  siblingMessages?: readonly MailMessageSummary[]
  onMailChanged?: () => void
}

const FOLDER_SCAN_PAGE_SIZE = 50
const MAX_THREAD_FETCH_COUNT = 12

const sentFolderCache = new Map<string, string | null>()

function createInitialThreadState(): MailThreadState {
  return {
    items: [],
    syncing: false,
    hasThread: false,
    displayMode: "single",
    quickReplyText: "",
    sending: false,
    sendError: null,
  }
}

async function resolveSentFolderName(account: EmailAccount): Promise<string | null> {
  if (sentFolderCache.has(account.id)) {
    return sentFolderCache.get(account.id) ?? null
  }

  const result = await fetchFolders(account)
  if (!result.ok) return null

  const sentFolder = result.data.find(
    folder => resolveFolderRole(folder.name, folder.flags) === "sent",
  )
  const resolved = sentFolder?.name ?? null
  sentFolderCache.set(account.id, resolved)
  return resolved
}

function resolveInboxFolderName(currentFolder: string): string | null {
  return currentFolder.toUpperCase() === "INBOX" ? null : "INBOX"
}

function buildQuickReplySendPayload(
  targetMail: MailMessageDetail,
  toAddress: string,
  references: string,
  replyBody: string,
  signature?: string,
): { sendInput: SendMailInput; optimisticText: string } {
  const draft = buildReplyDraft(targetMail)
  const trimmedBody = replyBody.trim()
  const signatureBlock = signature?.trim() ? `\n\n--\n${signature.trim()}` : ""
  const bodyWithSig = `${trimmedBody}${signatureBlock}`
  const fullText = draft.quotedText
    ? `${bodyWithSig}\n\n${draft.quotedText}`
    : bodyWithSig

  return {
    sendInput: {
      to: [toAddress],
      subject: draft.subject,
      text: fullText,
      inReplyTo: draft.inReplyTo || undefined,
      references: references || draft.references || undefined,
    },
    optimisticText: trimmedBody,
  }
}

function normalizeSentMessageId(raw: string | undefined): string {
  const trimmed = raw?.trim() || ""
  if (!trimmed) return ""
  if (trimmed.startsWith("<") && trimmed.endsWith(">")) return trimmed
  const inner = trimmed.replace(/^<+|>+$/g, "")
  return inner ? `<${inner}>` : ""
}

function buildOptimisticMail(
  account: EmailAccount,
  toAddress: string,
  subject: string,
  text: string,
  inReplyTo: string,
  references: string,
  localId: string,
): MailMessageDetail {
  const displayName = account.name?.trim()
  const hasCustomName =
    Boolean(displayName) &&
    displayName.toLowerCase() !== account.email.trim().toLowerCase()

  return {
    uid: -Date.now(),
    seq: 0,
    subject,
    from: [{ name: hasCustomName ? displayName : undefined, address: account.email }],
    to: [{ address: toAddress }],
    cc: [],
    bcc: [],
    replyTo: [],
    date: new Date().toISOString(),
    seen: true,
    flagged: false,
    hasAttachment: false,
    snippet: text.slice(0, 120),
    size: text.length,
    text,
    html: "",
    messageId: `<local-${localId}@scripting.local>`,
    inReplyTo,
    references,
    attachments: [],
  }
}

export function useMailThreadController({
  account,
  anchorMail,
  anchorFolder,
  siblingMessages,
  onMailChanged,
}: MailThreadInput): MailThreadController {
  const [state, setState] = useState<MailThreadState>(createInitialThreadState)
  const guard = useMemo(() => createRequestGuard(), [])
  const stateRef = useRef(state)
  stateRef.current = state

  const siblingMessagesRef = useRef(siblingMessages)
  siblingMessagesRef.current = siblingMessages

  const userSwitchedModeRef = useRef(false)
  const failedPayloadsRef = useRef<Map<string, SendMailInput>>(new Map())
  const inFlightDetailRef = useRef<Map<string, Promise<AppResult<MailMessageDetail>>>>(
    new Map(),
  )
  const normalizedSubject = anchorMail ? normalizeMailSubject(anchorMail.subject) : ""

  const commitItem = (
    item: ThreadMessageItem,
    autoEnterThread: boolean,
  ) => {
    setState(prev => {
      const merged = sortAndDedupeThreadItems([...prev.items, item])
      const hasThread = merged.length >= 2
      const nextMode: DetailDisplayMode =
        autoEnterThread && hasThread && !userSwitchedModeRef.current
          ? "thread"
          : prev.displayMode
      return {
        ...prev,
        items: merged,
        hasThread,
        displayMode: nextMode,
      }
    })
  }

  const persistSyncedCache = (
    subject: string,
    items: readonly ThreadMessageItem[],
  ) => {
    const cacheableEntries: CachedThreadEntry[] = items
      .filter(
        item =>
          item.status === "synced" &&
          !item.isQuotedFallback &&
          (item.uid > 0 || item.folder === "SENT_LOCAL"),
      )
      .map(item => ({
        folder: item.folder,
        uid: item.uid,
        mail: item.mail,
      }))
    if (cacheableEntries.length < 2) return
    void writeThreadCache(account.id, subject, cacheableEntries)
  }

  const loadThread = async (mail: MailMessageDetail) => {
    const token = guard.issue()
    const subject = normalizeMailSubject(mail.subject)
    const quotedFallbacks = extractQuotedThreadFallbacks(
      mail,
      account.email,
      account.name,
    )
    const baseAnchorItem = createThreadMessageItem(mail, anchorFolder, account.email)
    const anchorItem: ThreadMessageItem =
      quotedFallbacks.length > 0
        ? {
            ...baseAnchorItem,
            hasQuotedHistory: false,
            quotedText: "",
            sortOrderHint: 1,
          }
        : { ...baseAnchorItem, sortOrderHint: 1 }

    const initialItems = sortAndDedupeThreadItems([anchorItem, ...quotedFallbacks])
    const initialHasThread = initialItems.length >= 2

    setState(prev => ({
      ...prev,
      items: initialItems,
      syncing: Boolean(subject),
      hasThread: initialHasThread,
      displayMode:
        initialHasThread && !userSwitchedModeRef.current
          ? "thread"
          : prev.displayMode,
    }))

    if (!subject) return

    const knownIds = new Set<string>(collectMessageThreadIds(mail))
    const anchorParticipants = collectParticipantEmails(mail)

    const cachedEntries = await readThreadCache(account.id, subject)
    if (!guard.isCurrent(token)) return

    if (cachedEntries.length > 0) {
      const mergedSeeds: ThreadMessageItem[] = [...initialItems]
      for (const entry of cachedEntries) {
        if (entry.folder === anchorFolder && entry.uid === mail.uid) continue
        if (
          isDetailRelatedToThread(
            entry.mail,
            knownIds,
            subject,
            anchorParticipants,
            account.email,
          )
        ) {
          for (const id of collectMessageThreadIds(entry.mail)) {
            knownIds.add(id)
          }
          mergedSeeds.push(
            createThreadMessageItem(entry.mail, entry.folder, account.email),
          )
        }
      }

      const sortedSeeds = sortAndDedupeThreadItems(mergedSeeds)
      if (sortedSeeds.length >= 2) {
        setState(prev => ({
          ...prev,
          items: sortedSeeds,
          hasThread: true,
          displayMode: userSwitchedModeRef.current ? prev.displayMode : "thread",
        }))
      }
    }

    try {
      const candidates: { folder: string; uid: number; date: string }[] = []
      const seenFolderUid = new Set<string>([`${anchorFolder}:${mail.uid}`])

      const collectFromSummaries = (
        targetFolder: string,
        summaries: readonly MailMessageSummary[],
      ) => {
        for (const summary of summaries) {
          const key = `${targetFolder}:${summary.uid}`
          if (seenFolderUid.has(key)) continue
          if (
            !isSummaryCandidateForThread(
              summary,
              subject,
              anchorParticipants,
              account.email,
            )
          ) {
            continue
          }
          seenFolderUid.add(key)
          candidates.push({
            folder: targetFolder,
            uid: summary.uid,
            date: summary.date,
          })
        }
      }

      const preloadedSiblings = siblingMessagesRef.current
      if (preloadedSiblings && preloadedSiblings.length > 0) {
        collectFromSummaries(anchorFolder, preloadedSiblings)
      } else {
        const currentList = await fetchMessages(account, {
          folder: anchorFolder,
          page: 1,
          pageSize: FOLDER_SCAN_PAGE_SIZE,
        })
        if (!guard.isCurrent(token)) return
        if (currentList.ok) {
          collectFromSummaries(anchorFolder, currentList.data.messages)
        }
      }

      const extraFolders: string[] = []
      const sentFolder = await resolveSentFolderName(account)
      if (!guard.isCurrent(token)) return
      if (sentFolder && sentFolder !== anchorFolder) {
        extraFolders.push(sentFolder)
      }
      const inboxFolder = resolveInboxFolderName(anchorFolder)
      if (inboxFolder && !extraFolders.includes(inboxFolder)) {
        extraFolders.push(inboxFolder)
      }

      for (const targetFolder of extraFolders) {
        if (!guard.isCurrent(token)) return
        const listResult = await fetchMessages(account, {
          folder: targetFolder,
          page: 1,
          pageSize: FOLDER_SCAN_PAGE_SIZE,
        })
        if (!guard.isCurrent(token)) return
        if (listResult.ok) {
          collectFromSummaries(targetFolder, listResult.data.messages)
        }
      }

      const toFetch = candidates
        .sort((left, right) => Date.parse(right.date || "") - Date.parse(left.date || ""))
        .slice(0, MAX_THREAD_FETCH_COUNT)

      const fetchedItems: ThreadMessageItem[] = []

      for (const candidate of toFetch) {
        if (!guard.isCurrent(token)) return
        const detailResult = await fetchMessageDetail(
          account,
          candidate.uid,
          candidate.folder,
        )
        if (!guard.isCurrent(token) || !detailResult.ok) continue

        const detail = detailResult.data
        if (
          !isDetailRelatedToThread(
            detail,
            knownIds,
            subject,
            anchorParticipants,
            account.email,
          )
        ) {
          continue
        }

        for (const id of collectMessageThreadIds(detail)) {
          knownIds.add(id)
        }

        const nextItem = createThreadMessageItem(
          detail,
          candidate.folder,
          account.email,
        )
        fetchedItems.push(nextItem)
        commitItem(nextItem, true)
      }

      if (!guard.isCurrent(token)) return
      const finalCachedItems = sortAndDedupeThreadItems([
        ...stateRef.current.items,
        ...fetchedItems,
      ])
      setState(prev => ({ ...prev, syncing: false }))
      persistSyncedCache(subject, finalCachedItems)
    } catch (error: unknown) {
      console.warn("[mail-thread] 聚合会话失败:", error)
      if (guard.isCurrent(token)) {
        setState(prev => ({ ...prev, syncing: false }))
      }
    }
  }

  useEffect(() => {
    guard.invalidate()
    userSwitchedModeRef.current = false
    failedPayloadsRef.current.clear()
    inFlightDetailRef.current.clear()

    if (!anchorMail) {
      setState(createInitialThreadState())
      return () => {
        guard.invalidate()
      }
    }

    void loadThread(anchorMail)

    return () => {
      guard.invalidate()
    }
  }, [account.id, anchorFolder, anchorMail?.uid])

  const setDisplayMode = (mode: DetailDisplayMode) => {
    userSwitchedModeRef.current = true
    setState(prev => ({ ...prev, displayMode: mode }))
  }

  const toggleDisplayMode = () => {
    userSwitchedModeRef.current = true
    setState(prev => ({
      ...prev,
      displayMode: prev.displayMode === "thread" ? "single" : "thread",
    }))
  }

  const setQuickReplyText = (text: string) => {
    setState(prev => ({ ...prev, quickReplyText: text, sendError: null }))
  }

  const dispatchSend = async (
    localId: string,
    sendInput: SendMailInput,
  ): Promise<AppError | null> => {
    setState(prev => ({ ...prev, sending: true, sendError: null }))
    try {
      const result = await sendMail(account, sendInput)
      if (!result.ok) {
        failedPayloadsRef.current.set(localId, sendInput)
        setState(prev => ({
          ...prev,
          sending: false,
          sendError: result.error,
          items: prev.items.map(item =>
            item.localId === localId ? { ...item, status: "failed" } : item,
          ),
        }))
        return result.error
      }

      failedPayloadsRef.current.delete(localId)
      void recordSentRecipients(sendInput.to).catch(error => {
        console.warn("[mail-thread] 记录联系人失败:", error)
      })

      const sentMessageId = normalizeSentMessageId(result.data?.messageId)
      const applySentUpdate = (items: readonly ThreadMessageItem[]) =>
        sortAndDedupeThreadItems(
          items.map(item =>
            item.localId === localId
              ? {
                  ...item,
                  status: "synced" as const,
                  mail: sentMessageId
                    ? { ...item.mail, messageId: sentMessageId }
                    : item.mail,
                }
              : item,
          ),
        )

      const nextItems = applySentUpdate(stateRef.current.items)
      setState(prev => ({
        ...prev,
        sending: false,
        sendError: null,
        items: applySentUpdate(prev.items),
      }))
      if (normalizedSubject) {
        persistSyncedCache(normalizedSubject, nextItems)
      }
      onMailChanged?.()
      return null
    } catch (error: unknown) {
      const appError = toAppError(error, "发送回复失败")
      failedPayloadsRef.current.set(localId, sendInput)
      setState(prev => ({
        ...prev,
        sending: false,
        sendError: appError,
        items: prev.items.map(item =>
          item.localId === localId ? { ...item, status: "failed" } : item,
        ),
      }))
      return appError
    }
  }

  const sendQuickReply = async (): Promise<AppError | null> => {
    const current = stateRef.current
    if (!anchorMail || current.sending) return null

    const body = current.quickReplyText.trim()
    if (!body) return null

    const target = resolveQuickReplyTarget(
      current.items,
      account.email,
      anchorMail,
    )
    if (!target.toAddress) {
      return { kind: "validation", message: "无法识别收件人地址，请展开写信页发送。" }
    }

    const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const { sendInput, optimisticText } = buildQuickReplySendPayload(
      target.anchorMail,
      target.toAddress,
      target.references,
      body,
      account.signature,
    )

    const optimisticMail = buildOptimisticMail(
      account,
      target.toAddress,
      sendInput.subject,
      optimisticText,
      sendInput.inReplyTo ?? "",
      sendInput.references ?? "",
      localId,
    )
    const optimisticItem = createThreadMessageItem(
      optimisticMail,
      "SENT_LOCAL",
      account.email,
      "sending",
      localId,
    )

    userSwitchedModeRef.current = true
    setState(prev => {
      const nextItems = sortAndDedupeThreadItems([...prev.items, optimisticItem])
      return {
        ...prev,
        items: nextItems,
        hasThread: nextItems.length >= 2,
        displayMode: "thread",
        quickReplyText: "",
        sendError: null,
      }
    })

    return dispatchSend(localId, sendInput)
  }

  const retryFailedReply = async (localId: string): Promise<AppError | null> => {
    const payload = failedPayloadsRef.current.get(localId)
    if (!payload || stateRef.current.sending) return null

    setState(prev => ({
      ...prev,
      items: prev.items.map(item =>
        item.localId === localId ? { ...item, status: "sending" } : item,
      ),
    }))
    return dispatchSend(localId, payload)
  }

  const refreshThread = async (): Promise<void> => {
    if (!anchorMail) return
    await loadThread(anchorMail)
  }

  const loadItemDetail = async (
    item: ThreadMessageItem,
  ): Promise<AppResult<MailMessageDetail>> => {
    if (
      item.uid <= 0 ||
      !item.folder ||
      item.folder === "SENT_LOCAL" ||
      item.folder === "QUOTED_HISTORY"
    ) {
      return fail("validation", "该消息没有对应的服务器原件，无法加载附件。")
    }

    const latest = stateRef.current.items.find(
      entry => entry.folder === item.folder && entry.uid === item.uid,
    )
    const latestVisible = selectVisibleAttachments(latest?.mail.attachments)
    if (
      latest &&
      latestVisible.length > 0 &&
      latestVisible.every(attachment => Boolean(attachment.content))
    ) {
      return ok(latest.mail)
    }

    const inflightKey = `${item.folder}:${item.uid}`
    const existingRequest = inFlightDetailRef.current.get(inflightKey)
    if (existingRequest) {
      return existingRequest
    }

    const request = (async (): Promise<AppResult<MailMessageDetail>> => {
      try {
        const result = await fetchMessageDetail(account, item.uid, item.folder)
        if (result.ok) {
          const persisted = await persistMailAttachmentsToDisk(
            { accountId: account.id, folder: item.folder, uid: item.uid },
            result.data,
          )
          const mergedAttachments = (result.data.attachments ?? []).map(
            (attachment, index) => ({
              ...attachment,
              localPath: persisted.attachments?.[index]?.localPath ?? attachment.localPath,
            }),
          )
          const enrichedDetail: MailMessageDetail = {
            ...result.data,
            attachments: mergedAttachments,
          }
          const refreshedItem = createThreadMessageItem(
            enrichedDetail,
            item.folder,
            account.email,
          )
          commitItem(refreshedItem, false)
          if (normalizedSubject) {
            persistSyncedCache(
              normalizedSubject,
              sortAndDedupeThreadItems([...stateRef.current.items, refreshedItem]),
            )
          }
          return ok(enrichedDetail)
        }
        return result
      } catch (error: unknown) {
        return { ok: false, error: toAppError(error, "加载附件内容失败") }
      } finally {
        inFlightDetailRef.current.delete(inflightKey)
      }
    })()

    inFlightDetailRef.current.set(inflightKey, request)
    return request
  }

  const buildExpandedReplyDraft = () => {
    if (!anchorMail) return null
    const current = stateRef.current
    const target = resolveQuickReplyTarget(
      current.items,
      account.email,
      anchorMail,
    )
    const draft = buildReplyDraft(target.anchorMail)
    return {
      ...draft,
      to: target.toAddress || draft.to,
      references: target.references || draft.references,
      body: current.quickReplyText.trim(),
    }
  }

  return {
    state,
    canSwitchDisplayMode: state.hasThread,
    setDisplayMode,
    toggleDisplayMode,
    setQuickReplyText,
    sendQuickReply,
    retryFailedReply,
    refreshThread,
    loadItemDetail,
    buildExpandedReplyDraft,
  }
}
