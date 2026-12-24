import {
  isCronRunning,
  isEnvEnabled,
  isSubscriptionRunning,
  listConfigFiles,
  listCrons,
  listEnvs,
  listLogFiles,
  listScriptFiles,
  listSubscriptions,
  type Cron,
} from "../api"

export type HomeStatValue = {
  value: string
  extra?: string
}

export type HomeStats = {
  subscriptions?: HomeStatValue
  crons?: HomeStatValue
  envs?: HomeStatValue
  scripts?: HomeStatValue
  configs?: HomeStatValue
  logs?: HomeStatValue
}

export const RECENT_LIMIT = 5

function pickRecent(list: Cron[]): Cron[] {
  return list
    .filter(c => !!c.last_execution_time)
    .sort((a, b) => (b.last_execution_time ?? 0) - (a.last_execution_time ?? 0))
    .slice(0, RECENT_LIMIT)
}

export async function loadHomeStats(
  onPartial: (patch: HomeStats) => void,
  onRecent?: (list: Cron[]) => void,
): Promise<void> {
  async function fill(key: keyof HomeStats, load: () => Promise<HomeStatValue>) {
    try {
      onPartial({ [key]: await load() })
    } catch {
    }
  }

  await Promise.all([
    fill("subscriptions", async () => {
      const list = await listSubscriptions()
      const running = list.filter(isSubscriptionRunning).length
      return { value: String(list.length), extra: running > 0 ? `${running} 运行中` : undefined }
    }),
    fill("crons", async () => {
      const list = await listCrons()
      onRecent?.(pickRecent(list))
      const running = list.filter(isCronRunning).length
      return { value: String(list.length), extra: running > 0 ? `${running} 运行中` : undefined }
    }),
    fill("envs", async () => {
      const list = await listEnvs()
      const enabled = list.filter(isEnvEnabled).length
      return { value: String(list.length), extra: `${enabled} 启用` }
    }),
    fill("scripts", async () => {
      const list = await listScriptFiles()
      return { value: String(list.length) }
    }),
    fill("configs", async () => {
      const list = await listConfigFiles()
      return { value: String(list.length) }
    }),
    fill("logs", async () => {
      const list = await listLogFiles()
      return { value: String(list.length) }
    }),
  ])
}
