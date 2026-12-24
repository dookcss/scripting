import { Navigation, Script } from "scripting"
import { createLogger } from "./core/logger"
import { startAppInstance, stopAppInstance } from "./core/app-lifecycle"
import { RootView } from "./views/RootView"

const log = createLogger("app")

function cleanup(): void {
  stopAppInstance()
}

async function run() {
  const canMinimize = Script.supportsMinimization()
  if (canMinimize) {
    Script.enableMinimize()
  }

  startAppInstance()

  await Navigation.present({
    element: <RootView />,
    modalPresentationStyle: "fullScreen",

    swipeBackBehavior: canMinimize ? "minimize" : "dismiss",
  })

  if (Script.isMinimized()) return

  cleanup()
  Script.exit()
}

run().catch(async error => {
  log.event("error", "app.failed", { error })
  try {
    await Dialog.alert({ title: "启动失败", message: error instanceof Error ? error.message : "无法启动 QQ音乐，请重试" })
      .catch(alertError => log.warn(`启动失败提示不可用：${String(alertError)}`))
  } finally {
    try { cleanup() } finally { Script.exit() }
  }
})
