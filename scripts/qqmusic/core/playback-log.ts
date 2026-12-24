import { createLogger, LogFields, LogLevel, newTraceId } from "./logger"

const log = createLogger("player")

export class PlaybackTrace {
  readonly id = newTraceId("play")
  private readonly startedAt = Date.now()
  private stage = "request"
  private lastStatus: TimeControlStatus | null = null
  constructor(private readonly songMid: string | undefined, action: "load" | "resume") {
    this.event("info", "play.request", { action })
  }
  enter(stage: string, fields: LogFields = {}): void {
    this.stage = stage
    this.event("debug", "play.stage", fields)
  }
  event(level: LogLevel, event: string, fields: LogFields = {}): void {
    log.event(level, event, () => {
      const context = { traceId: this.id, songMid: this.songMid, stage: this.stage, elapsedMs: Date.now() - this.startedAt }
      return { ...context, ...fields, ...context }
    })
  }
  nativeStatus(status: TimeControlStatus): void {
    if (status === this.lastStatus) return
    this.lastStatus = status
    this.stage = status === TimeControlStatus.playing ? "playing" : "buffering"
    const name = status === TimeControlStatus.playing ? "playing" : status === TimeControlStatus.paused ? "paused" : "waiting"
    this.event("info", "play.native_status", { status: name })
  }
}
