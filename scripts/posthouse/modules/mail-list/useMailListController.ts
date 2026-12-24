import { useEffect, useMemo, useReducer, useRef } from "scripting"
import { createRequestGuard } from "../../common"
import type { AppError } from "../../common"
import {
  applyMailAction,
  fetchFolders,
  fetchMessages,
  findAccount,
  seedContactsFromMessages,
} from "../../core"
import type { EmailAccount, MailMessageSummary } from "../../core"
import {
  MAIL_PAGE_SIZE,
  createInitialState,
  isSameDataset,
  mailListReducer,
} from "./mailListState"
import type { MailListQuery, MailListState } from "./mailListState"

const SEARCH_DEBOUNCE_MS = 500

const MARK_SEEN_BATCH_SIZE = 100

export type MailListController = {
  account: EmailAccount | null
  state: MailListState

  reload: () => void

  refresh: () => Promise<void>
  loadMore: () => void
  selectFolder: (folder: string) => void
  toggleUnseenOnly: () => void
  changeKeyword: (keyword: string) => void
  setSearchPresented: (presented: boolean) => void
  enterSelectionMode: () => void
  exitSelectionMode: () => void
  toggleSelection: (uid: number) => void
  toggleSelectAll: () => void
  toggleSeen: (message: MailMessageSummary) => Promise<AppError | null>
  markSelectedSeen: (seen: boolean) => Promise<AppError | null>
  markAllLoadedRead: () => Promise<AppError | null>
  toggleFlagged: (message: MailMessageSummary) => Promise<void>
  deleteMessage: (uid: number) => Promise<AppError | null>
  deleteSelected: () => Promise<AppError | null>
}

export function useMailListController(accountId: string): MailListController {
  const [state, dispatch] = useReducer(mailListReducer, createInitialState())

  const account = useMemo(() => findAccount(accountId), [accountId])

  const listGuard = useMemo(() => createRequestGuard(), [])
  const folderGuard = useMemo(() => createRequestGuard(), [])

  const stateRef = useRef(state)
  stateRef.current = state

  const accountRef = useRef(account)
  accountRef.current = account

  const batchLockRef = useRef(false)

  const loadFolders = async () => {
    const current = accountRef.current
    if (!current) return

    const token = folderGuard.issue()
    const result = await fetchFolders(current)
    if (!folderGuard.isCurrent(token)) return

    if (result.ok) {
      dispatch({ type: "foldersLoaded", folders: result.data })
    }

  }

  const loadMessages = async (query: MailListQuery, silent: boolean) => {
    const current = accountRef.current
    if (!current) return

    const token = listGuard.issue()
    dispatch({ type: "loadStarted", query, silent })

    const result = await fetchMessages(current, {
      folder: query.folder,
      page: query.page,
      pageSize: MAIL_PAGE_SIZE,
      unseenOnly: query.unseenOnly,
      keyword: query.keyword || undefined,
    })

    if (!listGuard.isCurrent(token)) return

    if (result.ok) {
      dispatch({
        type: "loadSucceeded",
        query,
        messages: result.data.messages,
        total: result.data.total,
      })
      const addresses = result.data.messages.flatMap(msg => [
        ...(msg.from ?? []),
        ...(msg.to ?? []),
      ])
      void seedContactsFromMessages(addresses, current.email).catch(error => {
        console.warn("[contacts] 沉淀联系人失败:", error)
      })
    } else {
      dispatch({ type: "loadFailed", error: result.error })
    }
  }

  const reload = () => {
    if (!accountRef.current) {
      dispatch({ type: "reset" })
      return
    }
    const query = { ...stateRef.current.query, page: 1 }
    loadFolders()
    loadMessages(query, false)
  }

  useEffect(() => {
    listGuard.invalidate()
    folderGuard.invalidate()
    dispatch({ type: "reset" })

    if (!account) return
    loadFolders()
    loadMessages(
      { folder: "INBOX", page: 1, keyword: "", unseenOnly: false },
      false,
    )

    return () => {
      listGuard.invalidate()
      folderGuard.invalidate()
    }
  }, [accountId])

  const keyword = state.query.keyword
  useEffect(() => {
    if (!accountRef.current) return
    if (state.status === "idle") return

    const timer = setTimeout(() => {
      const query = { ...stateRef.current.query, page: 1 }
      loadMessages(query, false)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [keyword])

  const refresh = async () => {
    const query = { ...stateRef.current.query, page: 1 }
    await loadMessages(query, true)
  }

  const loadMore = () => {
    const current = stateRef.current
    if (current.status === "loading" || current.status === "refreshing") return
    if (current.messages.length >= current.total) return

    loadMessages({ ...current.query, page: current.query.page + 1 }, true)
  }

  const selectFolder = (folder: string) => {
    const current = stateRef.current.query
    if (current.folder === folder) return
    loadMessages({ ...current, folder, page: 1 }, false)
  }

  const toggleUnseenOnly = () => {
    const current = stateRef.current.query
    loadMessages({ ...current, unseenOnly: !current.unseenOnly, page: 1 }, false)
  }

  const changeKeyword = (value: string) => {
    dispatch({ type: "keywordChanged", keyword: value })
  }

  const setSearchPresented = (presented: boolean) => {
    const previousKeyword = stateRef.current.query.keyword
    dispatch({ type: "searchPresentedChanged", presented })

    if (!presented && previousKeyword) {
      loadMessages(
        { ...stateRef.current.query, keyword: "", page: 1 },
        true,
      )
    }
  }

  const enterSelectionMode = () => {
    dispatch({ type: "selectionModeChanged", selecting: true })
  }

  const exitSelectionMode = () => {
    dispatch({ type: "selectionModeChanged", selecting: false })
  }

  const toggleSelection = (uid: number) => {
    dispatch({ type: "selectionToggled", uid })
  }

  const toggleSelectAll = () => {
    const current = stateRef.current
    const allSelected =
      current.messages.length > 0 &&
      current.selectedUids.size === current.messages.length

    dispatch({
      type: "selectionReplaced",
      uids: allSelected ? [] : current.messages.map(item => item.uid),
    })
  }

  const toggleSeen = async (
    message: MailMessageSummary,
  ): Promise<AppError | null> => {
    const current = accountRef.current
    if (!current) return null

    const targetFolder = stateRef.current.query.folder
    const nextSeen = !message.seen
    dispatch({
      type: "messagePatched",
      uid: message.uid,
      patch: { seen: nextSeen },
    })

    const result = await applyMailAction(
      current,
      { type: "markSeen", uids: [message.uid], seen: nextSeen },
      targetFolder,
    )
    if (!result.ok) {
      if (
        accountRef.current?.id === current.id &&
        stateRef.current.query.folder === targetFolder
      ) {
        dispatch({
          type: "messagePatched",
          uid: message.uid,
          patch: { seen: message.seen },
        })
      }
      return result.error
    }

    if (
      accountRef.current?.id === current.id &&
      stateRef.current.query.folder === targetFolder &&
      stateRef.current.query.unseenOnly &&
      nextSeen
    ) {
      dispatch({ type: "messagesSeenPatched", uids: [message.uid], seen: true })
      await refresh()
    }
    return null
  }

  const applyBatchMarkSeen = async (
    uids: readonly number[],
    seen: boolean,
  ): Promise<AppError | null> => {
    const current = accountRef.current
    if (!current || uids.length === 0) return null

    if (batchLockRef.current) return null
    batchLockRef.current = true
    const targetFolder = stateRef.current.query.folder
    const actionType = seen ? "markingRead" : "markingUnread"
    dispatch({ type: "batchActionStarted", action: actionType })

    const updatedUids: number[] = []
    try {
      for (let i = 0; i < uids.length; i += MARK_SEEN_BATCH_SIZE) {
        const chunk = uids.slice(i, i + MARK_SEEN_BATCH_SIZE)
        const result = await applyMailAction(
          current,
          { type: "markSeen", uids: chunk, seen },
          targetFolder,
        )
        if (!result.ok) {
          if (
            updatedUids.length > 0 &&
            accountRef.current?.id === current.id &&
            stateRef.current.query.folder === targetFolder
          ) {
            dispatch({ type: "messagesSeenPatched", uids: updatedUids, seen })
          }
          return result.error
        }
        updatedUids.push(...chunk)
      }

      if (
        accountRef.current?.id === current.id &&
        stateRef.current.query.folder === targetFolder
      ) {
        dispatch({ type: "messagesSeenPatched", uids: updatedUids, seen })
        if (stateRef.current.query.unseenOnly && seen) {
          await refresh()
        }
      }
      return null
    } finally {
      batchLockRef.current = false
      dispatch({ type: "batchActionFinished" })
    }
  }

  const markSelectedSeen = async (seen: boolean): Promise<AppError | null> => {
    const { messages, selectedUids } = stateRef.current
    const targetUids = messages
      .filter(item => selectedUids.has(item.uid) && item.seen !== seen)
      .map(item => item.uid)

    if (targetUids.length === 0) {
      dispatch({ type: "selectionModeChanged", selecting: false })
      return null
    }

    const error = await applyBatchMarkSeen(targetUids, seen)
    if (!error) {
      dispatch({ type: "selectionModeChanged", selecting: false })
    }
    return error
  }

  const markAllLoadedRead = async (): Promise<AppError | null> => {
    const unreadUids = stateRef.current.messages
      .filter(item => !item.seen)
      .map(item => item.uid)

    if (unreadUids.length === 0) return null
    return applyBatchMarkSeen(unreadUids, true)
  }

  const toggleFlagged = async (message: MailMessageSummary) => {
    const current = accountRef.current
    if (!current) return

    const nextFlagged = !message.flagged
    dispatch({
      type: "messagePatched",
      uid: message.uid,
      patch: { flagged: nextFlagged },
    })

    const result = await applyMailAction(
      current,
      { type: "flag", uids: [message.uid], flagged: nextFlagged },
      stateRef.current.query.folder,
    )
    if (!result.ok) {
      dispatch({
        type: "messagePatched",
        uid: message.uid,
        patch: { flagged: message.flagged },
      })
    }
  }

  const deleteMessages = async (
    uids: readonly number[],
  ): Promise<AppError | null> => {
    const current = accountRef.current
    if (!current || uids.length === 0) return null

    if (batchLockRef.current) return null
    batchLockRef.current = true
    dispatch({ type: "batchActionStarted", action: "deleting" })

    try {
      const result = await applyMailAction(
        current,
        { type: "delete", uids: uids.slice() },
        stateRef.current.query.folder,
      )
      if (!result.ok) return result.error

      dispatch({ type: "messagesRemoved", uids })

      await refresh()
      return null
    } finally {
      batchLockRef.current = false
      dispatch({ type: "batchActionFinished" })
    }
  }

  const deleteMessage = (uid: number) => deleteMessages([uid])

  const deleteSelected = async () => {
    const uids = [...stateRef.current.selectedUids]
    const error = await deleteMessages(uids)
    if (!error) {
      dispatch({ type: "selectionModeChanged", selecting: false })
    }
    return error
  }

  return {
    account,
    state,
    reload,
    refresh,
    loadMore,
    selectFolder,
    toggleUnseenOnly,
    changeKeyword,
    setSearchPresented,
    enterSelectionMode,
    exitSelectionMode,
    toggleSelection,
    toggleSelectAll,
    toggleSeen,
    markSelectedSeen,
    markAllLoadedRead,
    toggleFlagged,
    deleteMessage,
    deleteSelected,
  }
}

export { isSameDataset }
