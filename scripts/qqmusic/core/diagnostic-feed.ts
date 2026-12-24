import {
  DiagnosticEntry,
  DiagnosticSessionMeta,
  createLogger,
  exportDiagnosticLogs,
  getDiagnosticEntries,
  getDiagnosticLogCount,
  getDiagnosticLogRevision,
  getDiagnosticSessionMeta,
  isDebugLogEnabled,
} from "./logger"

export const DIAGNOSTIC_REFRESH_MS = 500
export interface DiagnosticSnapshot {
  revision: number
  count: number
  enabled: boolean
  text: string
  entries: DiagnosticEntry[]
  session: DiagnosticSessionMeta
}

export function readDiagnosticSnapshot(): DiagnosticSnapshot {
  return {
    revision: getDiagnosticLogRevision(),
    count: getDiagnosticLogCount(),
    enabled: isDebugLogEnabled(),
    text: exportDiagnosticLogs(),
    entries: getDiagnosticEntries(),
    session: getDiagnosticSessionMeta(),
  }
}

export function watchDiagnosticLogs(
  onChange: (snapshot: DiagnosticSnapshot) => void,
  previousRevision = -1,
): () => void {
  let disposed = false
  let revision = previousRevision
  let timer: ReturnType<typeof setInterval> | null = null
  const stop = () => {
    disposed = true
    if (timer !== null) { clearInterval(timer); timer = null }
  }
  const update = () => {
    if (disposed || revision === getDiagnosticLogRevision()) return
    try {
      const snapshot = readDiagnosticSnapshot()
      revision = snapshot.revision
      onChange(snapshot)
    } catch (error) {
      stop()
      createLogger("diagnostics").event("warn", "diagnostics.refresh_failed", { error })
    }
  }
  timer = setInterval(update, DIAGNOSTIC_REFRESH_MS)
  update()
  return stop
}
