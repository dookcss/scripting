import { DANGER, SUCCESS, TEXT_SECONDARY, WARNING } from "../core/theme"

export function tunnelStatusColor(status?: string | null): any {
  switch (status?.toLowerCase()) {
    case "healthy":
    case "active":
      return SUCCESS
    case "degraded":
      return WARNING
    case "down":
    case "inactive":
      return DANGER
    default:
      return TEXT_SECONDARY
  }
}

export function tunnelStatusText(status?: string | null): string {
  switch (status?.toLowerCase()) {
    case "healthy":
    case "active":
      return "在线"
    case "degraded":
      return "异常"
    case "down":
    case "inactive":
      return "离线"
    default:
      return status || "未连接"
  }
}
