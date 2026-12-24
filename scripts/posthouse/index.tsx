import { Script, Navigation } from "scripting"
import { HomeScreenView } from "./modules/home/HomeScreenView"

async function run(): Promise<void> {

  await Navigation.present({
    element: <HomeScreenView showExitButton={true} />,
    modalPresentationStyle: "fullScreen",
  })

  Script.exit()
}

run()
