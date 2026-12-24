import { Navigation, Script } from "scripting"
import { CloudflareApp } from "./views/CloudflareApp"
import { parseAppDeepLink } from "./widget/params"

async function run() {
  const initialRoute = parseAppDeepLink(Script.queryParameters)
  await Navigation.present(
    <CloudflareApp initialRoute={initialRoute} />
  )
  Script.exit()
}

run()
