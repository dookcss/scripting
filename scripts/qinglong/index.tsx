import { Navigation, NavigationStack, Script } from "scripting"
import { RootPage } from "./views/RootPage"
import { acquireSingleInstance } from "./utils/singleInstance"

async function run() {
  const handle = acquireSingleInstance()
  if (!handle) {
    await Dialog.alert({
      title: "已在运行",
      message: "青龙客户端已在运行中，请先关闭当前实例再打开。",
      buttonLabel: "知道了",
    })
    Script.exit()
    return
  }

  try {
    await Navigation.present({
      element: (
        <NavigationStack>
          <RootPage showClose />
        </NavigationStack>
      ),
      modalPresentationStyle: "fullScreen",
    })
  } finally {
    handle.release()
  }
  Script.exit()
}

void run()
