import type { AppDeepLinkRoute, WidgetParsedParam, WidgetViewMode } from "./types"

function normalizeMode(raw: unknown): WidgetViewMode | undefined {
  const s = String(raw ?? "").trim().toLowerCase()
  if (!s) return undefined
  if (s === "usage" || s === "quota" || s === "额度" || s === "用量") return "usage"
  if (s === "zone" || s === "traffic" || s === "域名" || s === "流量") return "zone"
  if (s === "infra" || s === "tunnel" || s === "tunnels" || s === "pages" || s === "隧道") {
    return "infra"
  }
  return undefined
}

export function parseWidgetParameter(raw?: string | null): WidgetParsedParam {
  const text = String(raw ?? "").trim()
  if (!text) return {}

  if (text.startsWith("{")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>
      const mode = normalizeMode(obj.mode ?? obj.view)
      const zoneQuery = typeof obj.zone === "string"
        ? obj.zone.trim()
        : typeof obj.domain === "string"
          ? obj.domain.trim()
          : undefined
      return {
        ...(mode ? { mode } : {}),
        ...(zoneQuery ? { zoneQuery } : mode ? {} : {}),
      }
    } catch {

    }
  }

  const directMode = normalizeMode(text)
  if (directMode) return { mode: directMode }

  if (text.toLowerCase().startsWith("zone:")) {
    const z = text.slice(5).trim()
    return z ? { mode: "zone", zoneQuery: z } : { mode: "zone" }
  }

  if (text.includes(".") && !text.includes(" ")) {
    return { mode: "zone", zoneQuery: text }
  }

  return {}
}

export function parseAppDeepLink(params?: Record<string, any> | null): AppDeepLinkRoute | null {
  if (!params || typeof params !== "object") return null
  const route = String(params.route ?? "").trim()
  if (!route) return null

  if (route === "settings") return { kind: "settings" }
  if (route === "zones") return { kind: "zones" }
  if (route === "tunnels") return { kind: "tunnels" }
  if (route === "pages") return { kind: "pages" }

  if (route.startsWith("usage:")) {
    const detail = route.slice(6)
    if (detail === "workers" || detail === "kv" || detail === "d1" || detail === "r2") {
      return { kind: "usage", detail }
    }
    return { kind: "usage", detail: "workers" }
  }

  if (route === "zone" || route.startsWith("zone:")) {
    const zoneId = String(params.zoneId ?? (route.startsWith("zone:") ? route.slice(5) : "")).trim()
    const zoneName = typeof params.zoneName === "string" ? params.zoneName.trim() : undefined
    if (zoneId) {
      return { kind: "zone", zoneId, ...(zoneName ? { zoneName } : {}) }
    }
    return { kind: "zones" }
  }

  return null
}

export function nextWidgetMode(current: WidgetViewMode): WidgetViewMode {
  if (current === "usage") return "zone"
  if (current === "zone") return "infra"
  return "usage"
}

export function widgetModeLabel(mode: WidgetViewMode): string {
  switch (mode) {
    case "usage":
      return "额度"
    case "zone":
      return "流量"
    case "infra":
      return "服务"
  }
}
