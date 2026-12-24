import { logError } from "./logger"

const MAX_HISTORY_ITEMS = 100

const HISTORY_FILE_NAME = "hongguo-history.json"

export interface HistoryRecord {

  seriesId: string

  title: string

  cover: string

  totalEpisodes: number

  lastEpisodeIndex: number

  lastVid: string

  updatedAt: number
}

function getHistoryFilePath(): string {
  return `${FileManager.appGroupDocumentsDirectory}/${HISTORY_FILE_NAME}`
}

export function loadPlayHistory(): HistoryRecord[] {
  const filePath = getHistoryFilePath()
  if (!FileManager.existsSync(filePath)) {
    return []
  }

  try {
    const raw = FileManager.readAsStringSync(filePath)
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  } catch (error) {
    logError("history", "读取播放历史失败:", error)
    return []
  }
}

export function savePlayHistoryItem(record: Omit<HistoryRecord, "updatedAt">): void {
  const current = loadPlayHistory()
  const existingIdx = current.findIndex(item => item.seriesId === record.seriesId)

  const newRecord: HistoryRecord = {
    ...record,
    updatedAt: Date.now(),
  }

  let updatedList: HistoryRecord[]
  if (existingIdx >= 0) {

    const filtered = current.filter(item => item.seriesId !== record.seriesId)
    updatedList = [newRecord, ...filtered]
  } else {
    updatedList = [newRecord, ...current]
  }

  if (updatedList.length > MAX_HISTORY_ITEMS) {
    updatedList = updatedList.slice(0, MAX_HISTORY_ITEMS)
  }

  try {
    FileManager.writeAsStringSync(getHistoryFilePath(), JSON.stringify(updatedList))
  } catch (error) {
    logError("history", "写入播放历史失败:", error)
  }
}

export function removePlayHistoryItem(seriesId: string): void {
  const current = loadPlayHistory()
  const updatedList = current.filter(item => item.seriesId !== seriesId)
  try {
    FileManager.writeAsStringSync(getHistoryFilePath(), JSON.stringify(updatedList))
  } catch (error) {
    logError("history", "删除播放历史失败:", error)
  }
}

export function clearPlayHistory(): void {
  const filePath = getHistoryFilePath()
  if (FileManager.existsSync(filePath)) {
    try {
      FileManager.removeSync(filePath)
    } catch (error) {
      logError("history", "清空播放历史失败:", error)
    }
  }
}

export function formatHistoryTime(timestamp: number): string {
  const now = new Date()
  const date = new Date(timestamp)
  const diffMs = now.getTime() - timestamp

  if (diffMs < 60 * 1000) {
    return "刚刚"
  }
  if (diffMs < 60 * 60 * 1000) {
    const mins = Math.floor(diffMs / (60 * 1000))
    return `${mins}分钟前`
  }

  const isToday =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate()

  const hoursStr = String(date.getHours()).padStart(2, "0")
  const minsStr = String(date.getMinutes()).padStart(2, "0")
  const timeStr = `${hoursStr}:${minsStr}`

  if (isToday) {
    return `今天 ${timeStr}`
  }

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const isYesterday =
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate()

  if (isYesterday) {
    return `昨天 ${timeStr}`
  }

  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${month}-${day}`
}
