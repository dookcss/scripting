import { Navigation, Script } from "scripting"
import { App } from "./views/App"
import { isDebugEnabled, logError, logInfo } from "./core/logger"

async function run() {
  logInfo("app", `红果启动（调试日志${isDebugEnabled() ? "开启" : "关闭"}）`)

  if (Script.supportsMinimization()) {
    Script.enableMinimize()
  }

  Script.onResume(details => {
    logInfo("app", `脚本恢复运行（从最小化恢复：${details.resumeFromMinimized}）`)
  })

  await Navigation.present({
    element: <App />,
    modalPresentationStyle: "fullScreen",
  })

  Script.exit()
}

run().catch(error => {
  logError("app", "红果启动失败:", error)
  Script.exit()
})
