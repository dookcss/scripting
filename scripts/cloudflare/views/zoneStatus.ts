import { DANGER, SUCCESS, TEXT_SECONDARY, WARNING } from "../core/theme"

export function zoneStatusColor(status?: string | null, paused?: boolean): any {
  if (paused) return WARNING
  switch (status) {
    case "active":
      return SUCCESS
    case "pending":
    case "initializing":
      return WARNING
    case "moved":
    case "deactivated":
      return DANGER
    case "deleted":
      return TEXT_SECONDARY
    default:
      return TEXT_SECONDARY
  }
}

export function zoneStatusText(status?: string | null, paused?: boolean): string {
  if (paused) return "已暂停"
  switch (status) {
    case "active":
      return "已启用"
    case "pending":
      return "待验证"
    case "initializing":
      return "初始化中"
    case "moved":
      return "已移出"
    case "deactivated":
      return "已停用"
    case "deleted":
      return "已删除"
    default:
      return status || "未知"
  }
}
