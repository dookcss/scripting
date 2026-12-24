import { Script, useEffect, useState } from "scripting"
import { getUsageSummary, listPagesProjects, listWorkers, listZones, type UsageSummary } from "../API"
import { loadConfig, loadUsageCache, saveUsageCache, type CFConfig } from "../core/config"
import { parseAppDeepLink } from "../widget/params"
import { syncUsageIntoSnapshot } from "../widget/snapshot"
import type { AppDeepLinkRoute } from "../widget/types"

export interface OverviewData {
  config: CFConfig | null
  configLoaded: boolean
  summary: UsageSummary | null
  usageLoading: boolean
  refreshing: boolean
  usageError: string
  reload: () => Promise<void>
  syncConfigOnly: () => Promise<void>
  refreshUsage: (silent?: boolean) => Promise<void>
}

export function useOverviewData(options?: {
  onDeepLink?: (route: AppDeepLinkRoute) => void
}): OverviewData {
  const [config, setConfig] = useState<CFConfig | null>(null)
  const [configLoaded, setConfigLoaded] = useState(false)
  const [summary, setSummary] = useState<UsageSummary | null>(null)
  const [usageLoading, setUsageLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [usageError, setUsageError] = useState("")

  async function refreshUsage(silent = false): Promise<void> {
    if (!silent && !summary) {
      setUsageLoading(true)
    } else {
      setRefreshing(true)
    }
    setUsageError("")
    try {
      const next = await getUsageSummary()
      setSummary(next)
      void saveUsageCache(next)
      void syncUsageIntoSnapshot(next)
    } catch (e) {

      if (!summary) setUsageError(e instanceof Error ? e.message : String(e))
    } finally {
      setUsageLoading(false)
      setRefreshing(false)
    }
  }

  async function syncConfigOnly(): Promise<void> {
    const cfg = await loadConfig()
    setConfig(cfg)
    setConfigLoaded(true)
  }

  async function reload(): Promise<void> {
    const [cfg, cached] = await Promise.all([loadConfig(), loadUsageCache()])
    setConfig(cfg)
    setConfigLoaded(true)
    if (cached) {
      setSummary(cached)
      setUsageLoading(false)
    }
    if (cfg?.apiToken) {
      await refreshUsage(!!cached)
      void Promise.allSettled([listZones(), listWorkers(), listPagesProjects()])
    } else {
      setUsageLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    const offResume = Script.onResume(details => {
      const route = parseAppDeepLink(details.queryParameters)
      if (route && options?.onDeepLink) {
        options.onDeepLink(route)
      }
    })
    return () => {
      offResume()
    }
  }, [])

  return {
    config,
    configLoaded,
    summary,
    usageLoading,
    refreshing,
    usageError,
    reload,
    syncConfigOnly,
    refreshUsage,
  }
}
