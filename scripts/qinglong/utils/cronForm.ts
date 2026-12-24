import type { Cron, CronPayload } from "../api"

export type ScheduleMode = "normal" | "once" | "boot"

export type CronFormValues = {
  name: string
  command: string
  scheduleMode: ScheduleMode
  schedule: string
  extraSchedules: string
  labels: string
  taskBefore: string
  taskAfter: string
  logName: string
  workDir: string
  multiInstance: boolean
}

export function hasChineseChar(text?: string | null): boolean {
  if (!text) return false
  return /[\u3400-\u9fff]/.test(text)
}

export function validateLogName(logName: string): string | null {
  const trimmed = logName.trim()
  if (!trimmed || trimmed === "/dev/null") return null
  if (!trimmed.startsWith("/")) {
    if (trimmed.length > 100) return "相对日志名称不能超过 100 个字符。"
    const parts = trimmed.replace(/\\/g, "/").split("/")
    if (parts.some(p => p === "." || p === "..")) {
      return "日志名称不能包含 . 或 .. 路径段。"
    }
  }
  return null
}

export function detectScheduleMode(schedule?: string): ScheduleMode {
  if (schedule?.startsWith("@once")) return "once"
  if (schedule?.startsWith("@boot")) return "boot"
  return "normal"
}

export function parseLabels(text: string): string[] {
  return text
    .split(/[,，\s]+/)
    .map(item => item.trim())
    .filter(Boolean)
}

export function parseExtraSchedules(text: string): Array<{ schedule: string }> {
  return text
    .split(/[\n,，]+/)
    .map(item => item.trim())
    .filter(Boolean)
    .map(schedule => ({ schedule }))
}

export function formatExtraSchedules(list?: Array<{ schedule: string }> | null): string {
  if (!list || list.length === 0) return ""
  return list.map(item => item.schedule).join("\n")
}

export function resolveSchedule(values: CronFormValues): string {
  if (values.scheduleMode === "once") return "@once"
  if (values.scheduleMode === "boot") return "@boot"
  return values.schedule.trim()
}

function hadText(value?: string | null): boolean {
  return typeof value === "string" && value.trim().length > 0
}

export function buildCronPayload(values: CronFormValues, original?: Cron): CronPayload {
  const payload: CronPayload = {
    command: values.command.trim(),
    schedule: resolveSchedule(values),
  }

  const name = values.name.trim()
  if (name) payload.name = name
  else if (hadText(original?.name)) payload.name = ""

  const labels = parseLabels(values.labels)
  if (labels.length > 0) payload.labels = labels
  else if (original?.labels && original.labels.length > 0) payload.labels = []

  if (values.scheduleMode === "normal") {
    const extras = parseExtraSchedules(values.extraSchedules)
    if (extras.length > 0) payload.extra_schedules = extras
    else if (original?.extra_schedules && original.extra_schedules.length > 0) {
      payload.extra_schedules = []
    }
  } else if (original?.extra_schedules && original.extra_schedules.length > 0) {
    payload.extra_schedules = []
  }

  assignText(payload, "task_before", values.taskBefore, original?.task_before)
  assignText(payload, "task_after", values.taskAfter, original?.task_after)
  assignText(payload, "log_name", values.logName, original?.log_name)
  assignText(payload, "work_dir", values.workDir, original?.work_dir)

  if (values.multiInstance) payload.allow_multiple_instances = 1
  else if (original?.allow_multiple_instances === 1) payload.allow_multiple_instances = 0

  return payload
}

function assignText(
  payload: CronPayload,
  key: "task_before" | "task_after" | "log_name" | "work_dir",
  next: string,
  previous?: string | null,
): void {
  const value = next.trim()
  if (value) payload[key] = value
  else if (hadText(previous)) payload[key] = ""
}
