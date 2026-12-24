import { listZones, type CFZone } from "../API"
import { loadConfig, saveConfig } from "../core/config"

export interface ZoneSelection {
  zones: CFZone[]

  zoneId: string

  zoneName: string
}

export function zoneNameOf(zones: CFZone[], zoneId: string): string {
  return zones.find(z => z.id === zoneId)?.name || zoneId
}

export async function persistZoneSelection(
  zoneId: string,
  zoneName: string
): Promise<void> {
  const cfg = await loadConfig()
  if (cfg) {
    await saveConfig({ ...cfg, zoneId, zoneName })
  }
}

export async function resolveZoneSelection(
  initialZoneId?: string,
  options?: { forceRefresh?: boolean },
): Promise<ZoneSelection> {
  const [cfg, zones] = await Promise.all([
    loadConfig(),
    listZones(options?.forceRefresh ? { force: true } : undefined).catch(() => [] as CFZone[]),
  ])

  const requested = initialZoneId || cfg?.zoneId || ""

  const valid = requested !== "" && zones.some(z => z.id === requested)
  if (valid) {
    const zoneName =
      (initialZoneId
        ? zones.find(z => z.id === initialZoneId)?.name
        : undefined) || cfg?.zoneName || zoneNameOf(zones, requested)
    return { zones, zoneId: requested, zoneName }
  }

  if (zones.length === 0) {
    return { zones, zoneId: "", zoneName: "" }
  }

  const fallback = zones[0]!
  if (!cfg?.zoneId && cfg?.apiToken && cfg?.accountId) {
    await saveConfig({ ...cfg, zoneId: fallback.id, zoneName: fallback.name })
  }

  return { zones, zoneId: fallback.id, zoneName: fallback.name }
}

export async function getKnownZoneHint(
  initialZoneId?: string,
): Promise<{ zoneId: string; zoneName: string }> {
  const cfg = await loadConfig()
  if (initialZoneId) {
    return {
      zoneId: initialZoneId,
      zoneName: cfg?.zoneId === initialZoneId ? (cfg.zoneName ?? "") : "",
    }
  }
  return {
    zoneId: cfg?.zoneId ?? "",
    zoneName: cfg?.zoneName ?? "",
  }
}
