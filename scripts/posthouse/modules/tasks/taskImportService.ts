import { Script } from "scripting"
import { toAppError } from "../../common"
import type { AppResult } from "../../common"
import { fail, ok } from "../../common"
import type { ExtractedTask } from "../../ai"

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function buildDueComponents(due: string): DateComponents | null {
  if (!due) return null

  if (DATE_ONLY_PATTERN.test(due)) {
    const [year, month, day] = due.split("-").map(Number)
    return new DateComponents({ year, month, day })
  }

  const date = new Date(due)
  if (Number.isNaN(date.getTime())) return null
  return DateComponents.fromDate(date)
}

export type TaskImportResult = {
  imported: number
}

export async function importTasksToReminders(
  tasks: readonly ExtractedTask[],
  sourceSubject: string,
): Promise<AppResult<TaskImportResult>> {
  if (tasks.length === 0) {
    return fail("validation", "请至少选择一项待办", "no_selection")
  }

  try {
    const granted = await Script.requestAccess(["reminders"])
    if (!granted.includes("reminders")) {
      return fail(
        "permission",
        "未获得提醒事项访问权限，请在系统设置中允许后重试",
        "reminders_denied",
      )
    }

    const calendar = await Calendar.defaultForReminders()
    if (!calendar) {
      return fail(
        "notConfigured",
        "未找到可用的提醒事项列表，请先在系统提醒事项中创建一个列表",
        "no_reminder_list",
      )
    }

    const note = sourceSubject ? `来自邮件：${sourceSubject}` : "来自邮件"

    for (const task of tasks) {
      const reminder = new Reminder()
      reminder.calendar = calendar
      reminder.title = task.task
      reminder.notes = note

      const due = task.due ? buildDueComponents(task.due) : null
      if (due) {
        reminder.dueDateComponents = due
      }
      await reminder.save()
    }

    return ok({ imported: tasks.length })
  } catch (error: unknown) {
    return { ok: false, error: toAppError(error, "导入提醒事项失败") }
  }
}
