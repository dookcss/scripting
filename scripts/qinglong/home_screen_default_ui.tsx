import { NavigationStack, type VirtualNode } from "scripting"
import { RootPage } from "./views/RootPage"

export default function HomeScreenView(): VirtualNode {
  return (
    <NavigationStack>
      <RootPage />
    </NavigationStack>
  )
}
