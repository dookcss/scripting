import { Script, Widget } from "scripting"
import { CloudflareWidgetRoot } from "./widget/WidgetRoot"
import { refreshWidgetSnapshot } from "./widget/snapshot"

const WIDGET_RELOAD_MINUTES = 15

async function run() {
  const rawParameter = Widget.parameter || ""
  const family = Widget.family || "systemMedium"
  const result = await refreshWidgetSnapshot({ rawParameter })

  Widget.present(
    <CloudflareWidgetRoot
      result={result}
      family={family}
      rawParameter={rawParameter}
    />,
    {
      reloadPolicy: {
        policy: "after",
        date: new Date(Date.now() + WIDGET_RELOAD_MINUTES * 60 * 1000),
      },
    },
  )
  Script.exit()
}

run()
