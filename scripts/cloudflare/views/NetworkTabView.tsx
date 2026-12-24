import { HStack, Image, Text, VStack, useState, type VirtualNode } from "scripting"
import { BRAND, DANGER, HUE_PURPLE, HUE_SKY, INFO, SUCCESS, TEXT_SECONDARY } from "../core/theme"
import { GlassCanvas, glassCanvasTitle, glassServiceGrid, glassWideEntry } from "./glassCanvas"
import { GlassPanel, GlassPill } from "./glass"
import { DNSView } from "./DNSView"
import { WAFView } from "./WAFView"
import { RoutesView } from "./RoutesView"
import { TunnelsView } from "./TunnelsView"
import { RulesView } from "./RulesView"

type NetworkRoute = "dns" | "waf" | "routes" | "tunnels" | "rules"

const ROUTE_TITLES: Record<NetworkRoute, string> = {
  dns: "DNS 记录",
  waf: "WAF 防火墙",
  routes: "路由映射",
  tunnels: "安全隧道",
  rules: "规则配置",
}

function renderRoute(route: NetworkRoute): VirtualNode {
  switch (route) {
    case "dns":
      return <DNSView />
    case "waf":
      return <WAFView />
    case "routes":
      return <RoutesView />
    case "tunnels":
      return <TunnelsView />
    case "rules":
      return <RulesView />
  }
}

export function NetworkTabView(): VirtualNode {
  const [route, setRoute] = useState<NetworkRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function open(next: NetworkRoute) {
    setRouteKey(k => k + 1)
    setRoute(next)
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={route ? ROUTE_TITLES[route] : "网络"}
      navigationBarTitleDisplayMode="inline"
      navigationDestination={{
        content: route ? (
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
      <GlassCanvas mood="network">
        {glassCanvasTitle({
          title: "流量与防护",
          subtitle: "解析、路由、隧道与边缘防护",
        })}

        {glassWideEntry({
          systemName: "shield.lefthalf.filled",
          color: DANGER,
          title: "WAF 防火墙",
          subtitle: "自定义规则、动作与表达式，拦截恶意请求",
          tag: "防护",
          action: () => open("waf"),
        })}

        <VStack spacing={12} frame={{ maxWidth: "infinity" }}>
          <Text font={13} fontWeight="bold" foregroundStyle="secondaryLabel" padding={{ leading: 4 }}>
            流量入口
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
              systemName: "arrow.triangle.branch",
              color: SUCCESS,
              title: "路由映射",
              subtitle: "URL 路由绑定",
              action: () => open("routes"),
            },
            {
              systemName: "network",
              color: HUE_PURPLE,
              title: "安全隧道",
              subtitle: "Zero Trust 穿透",
              action: () => open("tunnels"),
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
            <Image systemName="checkmark.shield.fill" font={13} foregroundStyle={SUCCESS} />
            <Text font={13} fontWeight="semibold">最小权限原则</Text>
            <GlassPill padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}>
              <Text font={10} fontWeight="semibold" foregroundStyle={SUCCESS}>安全</Text>
            </GlassPill>
          </HStack>
          <Text font={12} foregroundStyle={TEXT_SECONDARY}>
            只为实际使用的模块勾选权限；仅浏览时给「读取」即可，需要变更再补「编辑」。
          </Text>
        </GlassPanel>
      </GlassCanvas>
    </VStack>
  )
}
