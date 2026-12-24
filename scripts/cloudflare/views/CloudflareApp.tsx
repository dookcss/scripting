import { NavigationStack, Tab, TabView, useState, type VirtualNode } from "scripting"
import type { AppDeepLinkRoute } from "../widget/types"
import { BRAND } from "../core/theme"
import { glassTabBarProps } from "./glass"
import { OverviewView } from "./OverviewView"
import { ZonesTabView } from "./ZonesTabView"
import { ComputeTabView } from "./ComputeTabView"
import { NetworkTabView } from "./NetworkTabView"

export function CloudflareApp(props?: { initialRoute?: AppDeepLinkRoute | null }): VirtualNode {
  const [tabIndex, setTabIndex] = useState(0)

  return (
    <TabView
      tabIndex={tabIndex}
      onTabIndexChanged={setTabIndex}
      tint={BRAND}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      {...glassTabBarProps()}
    >
      <Tab title="总览" systemImage="sparkles" value={0}>
        <NavigationStack>
          <OverviewView initialRoute={props?.initialRoute} />
        </NavigationStack>
      </Tab>
      <Tab title="域名" systemImage="globe" value={1}>
        <NavigationStack>
          <ZonesTabView />
        </NavigationStack>
      </Tab>
      <Tab title="计算" systemImage="cpu.fill" value={2}>
        <NavigationStack>
          <ComputeTabView />
        </NavigationStack>
      </Tab>
      <Tab title="网络" systemImage="shield.lefthalf.filled" value={3}>
        <NavigationStack>
          <NetworkTabView />
        </NavigationStack>
      </Tab>
    </TabView>
  )
}
