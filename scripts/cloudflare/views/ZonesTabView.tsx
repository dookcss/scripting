import { HStack, Image, Text, VStack, useState, type VirtualNode } from "scripting"
import { BRAND, HUE_SKY, INFO, SUCCESS, TEXT_SECONDARY } from "../core/theme"
import { GlassCanvas, glassCanvasTitle, glassServiceGrid, glassWideEntry } from "./glassCanvas"
import { GlassPanel, GlassPill } from "./glass"
import { ZonesView } from "./ZonesView"
import { DNSView } from "./DNSView"
import { WAFView } from "./WAFView"
import { RoutesView } from "./RoutesView"
import { RulesView } from "./RulesView"

type ZoneTabRoute = "list" | "dns" | "waf" | "routes" | "rules"

const ROUTE_TITLES: Record<ZoneTabRoute, string> = {
  list: "域名",
  dns: "DNS 记录",
  waf: "WAF 防火墙",
  routes: "路由映射",
  rules: "规则配置",
}

function renderRoute(route: Exclude<ZoneTabRoute, "list">): VirtualNode {
  switch (route) {
    case "dns":
      return <DNSView />
    case "waf":
      return <WAFView />
    case "routes":
      return <RoutesView />
    case "rules":
      return <RulesView />
  }
}

export function ZonesTabView(): VirtualNode {
  const [route, setRoute] = useState<ZoneTabRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function open(next: Exclude<ZoneTabRoute, "list">) {
    setRouteKey(k => k + 1)
    setRoute(next)
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={route ? ROUTE_TITLES[route] : "域名"}
      navigationBarTitleDisplayMode={route ? "inline" : "inline"}
      navigationDestination={{
        content: route === "list" ? (
          <VStack key={routeKey}><ZonesView /></VStack>
        ) : route ? (
          <VStack key={routeKey}>{renderRoute(route)}</VStack>
        ) : (
          <VStack />
        ),
        isPresented: route !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setRoute(null)
        },
      }}
    >
      <GlassCanvas mood="zones">
        {glassCanvasTitle({
          title: "站点总览",
          subtitle: "站点状态、流量分析与边缘安全配置的统一入口",
        })}

        {glassWideEntry({
          systemName: "globe",
          color: INFO,
          title: "全部域名",
          subtitle: "查看站点状态、套餐与默认域名设置",
          tag: "核心",
          action: () => setRoute("list"),
        })}

        <VStack spacing={12} frame={{ maxWidth: "infinity" }}>
          <Text font={13} fontWeight="bold" foregroundStyle="secondaryLabel" padding={{ leading: 4 }}>
            解析与安全
          </Text>
          {glassServiceGrid([
            {
              systemName: "list.bullet.rectangle",
              color: HUE_SKY,
              title: "DNS 记录",
              subtitle: "解析与代理状态",
              action: () => open("dns"),
            },
            {
              systemName: "shield.lefthalf.filled",
              color: "#EF4444",
              title: "WAF 防火墙",
              subtitle: "安全规则与拦截",
              action: () => open("waf"),
            },
            {
              systemName: "arrow.triangle.branch",
              color: SUCCESS,
              title: "路由映射",
              subtitle: "边缘函数绑定",
              action: () => open("routes"),
            },
            {
              systemName: "slider.horizontal.3",
              color: BRAND,
              title: "规则配置",
              subtitle: "重定向 · 头改写",
              action: () => open("rules"),
            },
          ])}
        </VStack>

        <GlassPanel cornerRadius={22} contentInset={15} spacing={8}>
          <HStack spacing={7} alignment="center">
            <Image systemName="lightbulb.fill" font={13} foregroundStyle={BRAND} />
            <Text font={13} fontWeight="semibold">使用提示</Text>
            <GlassPill padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}>
              <Text font={10} fontWeight="semibold" foregroundStyle={BRAND}>权限</Text>
            </GlassPill>
          </HStack>
          <Text font={12} foregroundStyle={TEXT_SECONDARY}>
            DNS 与 WAF 需要为具体域名勾选区域级读写权限；账户级的 DNS 视图无法替代。
          </Text>
        </GlassPanel>
      </GlassCanvas>
    </VStack>
  )
}
