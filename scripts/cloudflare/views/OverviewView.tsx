import {
  Button, HStack, Image, Text, VStack,
  useState,
  type VirtualNode,
} from "scripting"
import type { AppDeepLinkRoute } from "../widget/types"
import { INFO, TEXT_SECONDARY } from "../core/theme"
import { OverviewCanvas, type OverviewHandlers } from "./OverviewCanvas"
import { UsageDetailView } from "./UsageView"
import type { UsageDetailKind } from "./overviewQuota"
import { DNSView } from "./DNSView"
import { PagesView } from "./PagesView"
import { RoutesView } from "./RoutesView"
import { RulesView } from "./RulesView"
import { SettingsView } from "./SettingsView"
import { StorageView } from "./StorageView"
import { TunnelsView } from "./TunnelsView"
import { WAFView } from "./WAFView"
import { WorkersView } from "./WorkersView"
import { ZoneDetailView } from "./ZoneDetailView"
import { ZonesView } from "./ZonesView"
import { useOverviewData } from "./overviewData"

type OverviewRoute =
  | { kind: "settings" }
  | { kind: "zones" }
  | { kind: "zone"; zoneId: string; zoneName?: string }
  | { kind: "workers" }
  | { kind: "pages" }
  | { kind: "storage" }
  | { kind: "dns" }
  | { kind: "routes" }
  | { kind: "tunnels" }
  | { kind: "waf" }
  | { kind: "rules" }
  | { kind: "usage"; detail: UsageDetailKind }

function renderDestination(route: OverviewRoute): VirtualNode {
  switch (route.kind) {
    case "settings":
      return <SettingsView />
    case "zones":
      return <ZonesView />
    case "zone":
      return (
        <ZoneDetailView
          zone={{ id: route.zoneId, name: route.zoneName || "默认域名", status: "active" }}
        />
      )
    case "workers":
      return <WorkersView />
    case "pages":
      return <PagesView />
    case "storage":
      return <StorageView />
    case "dns":
      return <DNSView />
    case "routes":
      return <RoutesView />
    case "tunnels":
      return <TunnelsView />
    case "waf":
      return <WAFView />
    case "rules":
      return <RulesView />
    case "usage":
      return <UsageDetailView kind={route.detail} />
  }
}

function deepLinkToRoute(route: AppDeepLinkRoute): OverviewRoute {
  switch (route.kind) {
    case "usage":
      return { kind: "usage", detail: route.detail }
    case "zone":
      return { kind: "zone", zoneId: route.zoneId, zoneName: route.zoneName }
    default:
      return { kind: route.kind } as OverviewRoute
  }
}

export function OverviewView(props?: { initialRoute?: AppDeepLinkRoute | null }): VirtualNode {
  const data = useOverviewData({
    onDeepLink: route => {
      setRouteKey(k => k + 1)
      setActiveRoute(deepLinkToRoute(route))
    },
  })

  const [activeRoute, setActiveRoute] = useState<OverviewRoute | null>(() =>
    props?.initialRoute ? deepLinkToRoute(props.initialRoute) : null
  )
  const [routeKey, setRouteKey] = useState(1)

  function open(route: OverviewRoute) {
    setRouteKey(k => k + 1)
    setActiveRoute(route)
  }

  const handlers: OverviewHandlers = {
    openSettings: () => open({ kind: "settings" }),
    openZones: () => open({ kind: "zones" }),
    openWorkers: () => open({ kind: "workers" }),
    openPages: () => open({ kind: "pages" }),
    openStorage: () => open({ kind: "storage" }),
    openDns: () => open({ kind: "dns" }),
    openRoutes: () => open({ kind: "routes" }),
    openTunnels: () => open({ kind: "tunnels" }),
    openWaf: () => open({ kind: "waf" }),
    openRules: () => open({ kind: "rules" }),
    openUsageDetail: detail => open({ kind: "usage", detail }),
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle="Cloudflare"
      navigationBarTitleDisplayMode="inline"
      navigationDestination={{
        content: activeRoute ? (
          <VStack key={routeKey}>{renderDestination(activeRoute)}</VStack>
        ) : (
          <VStack />
        ),
        isPresented: activeRoute !== null,
        onChanged: (presented: boolean) => {
          if (!presented) {
            const prev = activeRoute?.kind
            setActiveRoute(null)
            if (prev === "settings") {
              void data.reload()
            } else if (prev === "zones" || prev === "zone") {
              void data.syncConfigOnly()
            }
          }
        },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={12} buttonStyle="borderless">
            <Button
              action={() => void data.refreshUsage(true)}
              buttonStyle="borderless"
            >
              <Image systemName="arrow.clockwise" font={16} foregroundStyle={INFO} />
            </Button>
            <Button
              action={() => open({ kind: "settings" })}
              buttonStyle="borderless"
            >
              <Image systemName="gearshape.fill" font={16} foregroundStyle={TEXT_SECONDARY} />
            </Button>
          </HStack>
        ),
      }}
    >
      <OverviewCanvas
        configLoaded={data.configLoaded}
        config={data.config}
        summary={data.summary}
        usageLoading={data.usageLoading}
        usageError={data.usageError}
        onRetryUsage={() => void data.refreshUsage(false)}
        handlers={handlers}
      />
    </VStack>
  )
}
