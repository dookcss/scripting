import { createLogger, LogFields, LogLevel, newTraceId } from "./logger"

export class OperationLog {
  readonly id = newTraceId("op")
  private readonly startedAt = Date.now()
  private readonly log
  private stage = "start"
  private issues = false
  get hasIssues(): boolean { return this.issues }
  constructor(tag: string, private readonly operation: string, fields: LogFields = {}) {
    this.log = createLogger(tag)
    this.event("info", "started", fields)
  }
  event(level: LogLevel, event: string, fields: LogFields = {}): void {
    if (level === "warn" || level === "error") this.issues = true
    this.log.event(level, this.operation + "." + event, () => {

      const context = { traceId: this.id, stage: this.stage, elapsedMs: Date.now() - this.startedAt }
      return { ...context, ...fields, ...context }
    })
  }
  enter(stage: string, fields: LogFields = {}): void {
    this.stage = stage
    this.event("debug", "stage", fields)
  }
}

function resultSummary(result: unknown): LogFields {
  if (result == null) return { available: false }
  if (Array.isArray(result) || result instanceof Set) return { count: Array.isArray(result) ? result.length : result.size }
  if (typeof result === "boolean") return { value: result }
  if (typeof result !== "object") return {}
  const value = result as Record<string, unknown>, fields: LogFields = {}
  for (const name of ["ok", "hasMore", "needRelogin", "liked", "fav"]) if (typeof value[name] === "boolean") fields[name] = value[name]
  for (const name of ["code", "total", "songCount"]) if (typeof value[name] === "number") fields[name] = value[name]
  for (const name of ["songs", "items", "fields"]) if (Array.isArray(value[name])) fields[name + "Count"] = value[name].length
  if (value.ok === false) for (const name of ["reason", "message"]) if (typeof value[name] === "string") fields[name] = value[name]
  return fields
}

export function observeOperation<Args extends unknown[], Result>(
  tag: string,
  operation: string,
  work: (span: OperationLog, ...args: Args) => Promise<Result>,
  options: { input?: (...args: NoInfer<Args>) => LogFields; falseIsFailure?: boolean } = {},
): (...args: Args) => Promise<Result> {
  return async (...args) => {
    let fields: LogFields = {}
    try { fields = options.input?.(...args) ?? {} } catch {  }
    const span = new OperationLog(tag, operation, fields)
    try {
      const result = await work(span, ...args)
      let summary: LogFields = {}
      try { summary = resultSummary(result) } catch {  }
      const failed = summary.ok === false || (options.falseIsFailure && (result === false || result === null))
      span.event(failed || span.hasIssues ? "warn" : "info", failed ? "rejected" : span.hasIssues ? "degraded" : "completed", summary)
      return result
    } catch (error) {
      span.event("error", "failed", { error })
      throw error
    }
  }
}
