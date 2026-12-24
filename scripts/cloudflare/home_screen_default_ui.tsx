import { NavigationStack, type VirtualNode } from "scripting"
import { OverviewView } from "./views/OverviewView"

export default function HomeScreenView(): VirtualNode {
  return (
    <NavigationStack>
      <OverviewView />
    </NavigationStack>
  )
}
