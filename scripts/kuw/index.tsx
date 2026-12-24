import { Navigation, Script } from "scripting"
import { bootstrapKuw } from "./src/app/bootstrap"
import { log } from "./src/core/logging/logger"
import { player } from "./src/features/player/player"
import { HomePage } from "./src/presentation/screens/home"

const TAG = "app"

async function main() {
  log.info(TAG, "启动（env=", Script.env, "）")
  log.info(TAG, "支持最小化:", String(Script.supportsMinimization()))

  let resolveResume: (() => void) | null = null
  let isPresenting = false

  const removeResumeListener = Script.onResume((details) => {
    log.info(TAG, "onResume 触发，fromMinimized=", details?.resumeFromMinimized)
    if (!isPresenting && resolveResume) {
      const resume = resolveResume
      resolveResume = null
      resume()
    }
  })

  try {
    await bootstrapKuw()
    log.info(TAG, "bootstrap 完成，进入呈现生命周期")

    while (true) {
      isPresenting = true
      await Navigation.present({
        element: <HomePage />,
        modalPresentationStyle: "overFullScreen",
      })
      isPresenting = false

      const st = player.getState()
      const shouldKeepAlive = (st === "playing" || st === "loading") && Script.supportsMinimization()
      log.info(TAG, "导航关闭，player 状态=", st, "保持后台=", shouldKeepAlive)

      if (shouldKeepAlive) {
        await Script.minimize()

        await new Promise<void>((resolve) => {
          resolveResume = resolve
        })
        log.info(TAG, "已从最小化被唤醒，重新呈现界面")
      } else {
        break
      }
    }
  } catch (e) {
    log.error(TAG, "运行异常:", e)
    log.error(
      TAG,
      "异常详情:",
      e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e),
    )
  } finally {
    removeResumeListener()
    Script.exit()
  }
}

main()
