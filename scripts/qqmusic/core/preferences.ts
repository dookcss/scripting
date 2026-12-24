import { STORAGE_KEY_BROWSE_FOCUS_BANNER } from "./config"
import { createLogger } from "./logger"

const log = createLogger("preferences")

type FocusBannerListener = (enabled: boolean) => void

const focusBannerListeners = new Set<FocusBannerListener>()

function readStoredFocusBannerFlag(): boolean {
  try {
    const raw = Storage.get<boolean>(STORAGE_KEY_BROWSE_FOCUS_BANNER)
    return typeof raw === "boolean" ? raw : true
  } catch (error) {
    log.warn(`读取焦点图卡片显示偏好失败，已回退默认开启：${String(error)}`)
    return true
  }
}

export function isBrowseFocusBannerEnabled(): boolean {
  return readStoredFocusBannerFlag()
}

export function setBrowseFocusBannerEnabled(enabled: boolean): void {
  const previous = readStoredFocusBannerFlag()
  try {
    Storage.set(STORAGE_KEY_BROWSE_FOCUS_BANNER, enabled)
  } catch (error) {
    log.warn(`保存焦点图卡片显示偏好失败：${String(error)}`)
  }
  if (previous === enabled) return
  log.event("info", "preferences.focus_banner_changed", { enabled })
  for (const listener of focusBannerListeners) {
    try {
      listener(enabled)
    } catch (error) {
      log.warn(`焦点图卡片偏好订阅回调异常：${String(error)}`)
    }
  }
}

export function subscribeBrowseFocusBanner(listener: FocusBannerListener): () => void {
  focusBannerListeners.add(listener)
  return () => {
    focusBannerListeners.delete(listener)
  }
}
