import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { cycleWidgetMode, cycleWidgetZone, refreshWidgetSnapshot } from "./widget/snapshot"

export const RefreshWidgetIntent = AppIntentManager.register({
  name: "CloudflareRefreshWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (rawParameter?: string) => {
    await refreshWidgetSnapshot({
      force: true,
      rawParameter: typeof rawParameter === "string" ? rawParameter : undefined,
    })
    Widget.reloadAll()
  },
})

export const CycleWidgetModeIntent = AppIntentManager.register({
  name: "CloudflareCycleWidgetMode",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    await cycleWidgetMode()
    Widget.reloadAll()
  },
})

export const CycleWidgetZoneIntent = AppIntentManager.register({
  name: "CloudflareCycleWidgetZone",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    await cycleWidgetZone()
    Widget.reloadAll()
  },
})
