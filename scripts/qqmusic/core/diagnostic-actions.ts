import { clearDiagnosticLogs, createLogger, emitProbeLog, exportDiagnosticLogs, getDiagnosticLogCount, isDebugLogEnabled, setDebugLogEnabled } from "./logger"

const log = createLogger("diagnostics")

export async function copyDiagnosticLogs(): Promise<boolean> {
  try { await Pasteboard.setString(exportDiagnosticLogs()); return true }
  catch (error) { log.event("warn", "diagnostics.copy_failed", { error }); return false }
}

export async function presentDiagnostics(openConsole?: () => Promise<void>): Promise<void> {
  try {
    const enabled = isDebugLogEnabled()
    const actions: Array<{ label: string; run: () => Promise<void> | void }> = [
      { label: enabled ? "关闭详细调试日志" : "开启详细调试日志", run: () => setDebugLogEnabled(!enabled) },
      {
        label: "复制最近诊断日志",
        run: async () => {
          const copied = await copyDiagnosticLogs()
          await Dialog.alert({ title: copied ? "已复制诊断日志" : "复制失败", message: copied ? "分享前请检查歌曲等个人信息。" : "请重试或打开调试控制台。" })
        },
      },
      ...(openConsole ? [{ label: "打开调试控制台", run: () => openConsole() }] : []),
      { label: "发一条测试日志", run: () => emitProbeLog() },
      { label: "清空本窗口诊断缓存", run: () => clearDiagnosticLogs() },
    ]
    const selected = await Dialog.actionSheet({
      title: "调试诊断",
      message: "本窗口最近 " + getDiagnosticLogCount() + " 条，仅存内存。关闭调试仍保留警告/错误；复制后分享前请检查个人信息。",
      actions: actions.map(item => ({ label: item.label })),
    })
    if (selected === null || selected === undefined || selected < 0 || selected >= actions.length) return
    await actions[selected].run()
  } catch (error) { log.event("warn", "diagnostics.menu_failed", { error }) }
}
