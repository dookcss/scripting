import { errMsg } from "./helpers"

export async function runAction(
  title: string,
  work: () => Promise<void>,
  onDone?: () => Promise<void> | void,
): Promise<boolean> {
  HapticFeedback.mediumImpact()
  try {
    await work()
    HapticFeedback.notificationSuccess()
    await onDone?.()
    return true
  } catch (e) {
    HapticFeedback.notificationError()
    await Dialog.alert({ title: `${title}失败`, message: errMsg(e) })
    return false
  }
}

export async function confirmDanger(options: {
  title: string
  message: string
  confirmLabel?: string
}): Promise<boolean> {
  HapticFeedback.heavyImpact()
  const ok = await Dialog.confirm({
    title: options.title,
    message: options.message,
    confirmLabel: options.confirmLabel ?? "确定",
    cancelLabel: "取消",
  })
  if (ok) HapticFeedback.notificationWarning()
  return ok
}

export function tapFeedback(): void {
  HapticFeedback.lightImpact()
}
