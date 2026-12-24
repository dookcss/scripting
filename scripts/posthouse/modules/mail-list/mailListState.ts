import type { AppError, AsyncStatus } from "../../common"
import type { MailFolder, MailMessageSummary } from "../../core"

export const MAIL_PAGE_SIZE = 30
export const DEFAULT_FOLDER = "INBOX"

export type BatchAction = "deleting" | "markingRead" | "markingUnread"

export type MailListQuery = {
  folder: string
  page: number
  keyword: string
  unseenOnly: boolean
}

export type MailListState = {
  query: MailListQuery
  folders: MailFolder[]
  messages: MailMessageSummary[]
  total: number
  status: AsyncStatus
  error: AppError | null

  selecting: boolean

  batchAction: BatchAction | null
  selectedUids: ReadonlySet<number>

  searchPresented: boolean
}

export type MailListAction =
  | { type: "reset" }
  | { type: "foldersLoaded"; folders: MailFolder[] }
  | { type: "loadStarted"; query: MailListQuery; silent: boolean }
  | {
      type: "loadSucceeded"
      query: MailListQuery
      messages: MailMessageSummary[]
      total: number
    }
  | { type: "loadFailed"; error: AppError }
  | { type: "messagePatched"; uid: number; patch: Partial<MailMessageSummary> }
  | { type: "messagesSeenPatched"; uids: readonly number[]; seen: boolean }
  | { type: "messagesRemoved"; uids: readonly number[] }
  | { type: "batchActionStarted"; action: BatchAction }
  | { type: "batchActionFinished" }
  | { type: "selectionModeChanged"; selecting: boolean }
  | { type: "selectionToggled"; uid: number }
  | { type: "selectionReplaced"; uids: readonly number[] }
  | { type: "searchPresentedChanged"; presented: boolean }
  | { type: "keywordChanged"; keyword: string }

export function createInitialQuery(): MailListQuery {
  return {
    folder: DEFAULT_FOLDER,
    page: 1,
    keyword: "",
    unseenOnly: false,
  }
}

export function createInitialState(): MailListState {
  return {
    query: createInitialQuery(),
    folders: [],
    messages: [],
    total: 0,
    status: "idle",
    error: null,
    selecting: false,
    batchAction: null,
    selectedUids: new Set<number>(),
    searchPresented: false,
  }
}

const EMPTY_SELECTION: ReadonlySet<number> = new Set<number>()

export function isSameDataset(
  left: MailListQuery,
  right: MailListQuery,
): boolean {
  return (
    left.folder === right.folder &&
    left.keyword === right.keyword &&
    left.unseenOnly === right.unseenOnly
  )
}

export function mailListReducer(
  state: MailListState,
  action: MailListAction,
): MailListState {
  switch (action.type) {
    case "reset":
      return createInitialState()

    case "foldersLoaded":
      return { ...state, folders: action.folders }

    case "loadStarted":
      return {
        ...state,
        query: action.query,

        status: action.silent ? "refreshing" : "loading",
        error: null,

        selectedUids: isSameDataset(state.query, action.query)
          ? state.selectedUids
          : EMPTY_SELECTION,
      }

    case "loadSucceeded": {
      const isFirstPage = action.query.page <= 1
      const messages = isFirstPage
        ? action.messages
        : mergeMessages(state.messages, action.messages)

      const availableUids = new Set(messages.map(item => item.uid))
      const selectedUids = new Set(
        [...state.selectedUids].filter(uid => availableUids.has(uid)),
      )

      return {
        ...state,
        query: action.query,
        messages,

        total: action.total,
        status: "ready",
        error: null,
        selectedUids,
      }
    }

    case "loadFailed":

      return { ...state, status: "error", error: action.error }

    case "messagePatched":
      return {
        ...state,
        messages: state.messages.map(item =>
          item.uid === action.uid ? { ...item, ...action.patch } : item,
        ),
      }

    case "messagesSeenPatched": {
      const targetUids = new Set(action.uids)
      if (targetUids.size === 0) return state

      if (state.query.unseenOnly && action.seen) {
        const messages = state.messages.filter(item => !targetUids.has(item.uid))
        const removedCount = state.messages.length - messages.length
        const selectedUids = new Set(
          [...state.selectedUids].filter(uid => !targetUids.has(uid)),
        )
        return {
          ...state,
          messages,
          total: Math.max(messages.length, state.total - removedCount),
          selectedUids,
        }
      }

      return {
        ...state,
        messages: state.messages.map(item =>
          targetUids.has(item.uid) ? { ...item, seen: action.seen } : item,
        ),
      }
    }

    case "messagesRemoved": {
      const removed = new Set(action.uids)
      if (removed.size === 0) return state

      const messages = state.messages.filter(item => !removed.has(item.uid))
      const selectedUids = new Set(
        [...state.selectedUids].filter(uid => !removed.has(uid)),
      )
      return {
        ...state,
        messages,

        total: Math.max(messages.length, state.total - removed.size),
        selectedUids,
      }
    }

    case "batchActionStarted":
      return { ...state, batchAction: action.action }

    case "batchActionFinished":
      return { ...state, batchAction: null }

    case "selectionModeChanged":
      return {
        ...state,
        selecting: action.selecting,

        batchAction: null,
        selectedUids: EMPTY_SELECTION,
      }

    case "selectionToggled": {
      const next = new Set(state.selectedUids)
      if (next.has(action.uid)) {
        next.delete(action.uid)
      } else {
        next.add(action.uid)
      }
      return { ...state, selectedUids: next }
    }

    case "selectionReplaced":
      return { ...state, selectedUids: new Set(action.uids) }

    case "searchPresentedChanged":
      return {
        ...state,
        searchPresented: action.presented,
        query: action.presented
          ? state.query
          : { ...state.query, keyword: "", page: 1 },
      }

    case "keywordChanged":
      return {
        ...state,
        query: { ...state.query, keyword: action.keyword, page: 1 },
      }

    default:
      return state
  }
}

function mergeMessages(
  current: readonly MailMessageSummary[],
  incoming: readonly MailMessageSummary[],
): MailMessageSummary[] {
  if (incoming.length === 0) return current.slice()

  const known = new Set(current.map(item => item.uid))
  const merged = current.slice()
  for (const message of incoming) {
    if (known.has(message.uid)) continue
    known.add(message.uid)
    merged.push(message)
  }
  return merged
}

export function hasMorePages(state: MailListState): boolean {
  return state.messages.length < state.total
}

export function isAllSelected(state: MailListState): boolean {
  return (
    state.messages.length > 0 &&
    state.selectedUids.size === state.messages.length
  )
}
