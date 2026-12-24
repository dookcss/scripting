import { HStack, Image, Text, VStack, useState, type VirtualNode } from "scripting"
import { BRAND, HUE_ORANGE, HUE_SKY, INFO, SUCCESS, TEXT_SECONDARY } from "../core/theme"
import { GlassCanvas, glassCanvasTitle, glassServiceGrid, glassWideEntry } from "./glassCanvas"
import { GlassPanel, GlassPill } from "./glass"
import { WorkersView } from "./WorkersView"
import { PagesView } from "./PagesView"
import { StorageView } from "./StorageView"

type ComputeRoute = "workers" | "pages" | "storage"

const ROUTE_TITLES: Record<ComputeRoute, string> = {
  workers: "Workers",
  pages: "Pages",
  storage: "边缘存储",
}

function renderRoute(route: ComputeRoute): VirtualNode {
  switch (route) {
    case "workers":
      return <WorkersView />
    case "pages":
      return <PagesView />
    case "storage":
      return <StorageView />
  }
}

export function ComputeTabView(): VirtualNode {
  const [route, setRoute] = useState<ComputeRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function open(next: ComputeRoute) {
    setRouteKey(k => k + 1)
    setRoute(next)
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={route ? ROUTE_TITLES[route] : "计算"}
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
      <GlassCanvas mood="compute">
        {glassCanvasTitle({
          title: "边缘计算",
          subtitle: "边缘函数、静态站点与三类数据存储",
        })}

        {glassWideEntry({
          systemName: "externaldrive.fill",
          color: HUE_SKY,
          title: "边缘存储中心",
          subtitle: "统一管理 KV 键值、D1 SQL 数据库与 R2 对象存储",
          tag: "存储",
          action: () => open("storage"),
        })}

        <VStack spacing={12} frame={{ maxWidth: "infinity" }}>
          <Text font={13} fontWeight="bold" foregroundStyle="secondaryLabel" padding={{ leading: 4 }}>
            边缘计算
          </Text>
          {glassServiceGrid([
            {
              systemName: "cpu.fill",
              color: BRAND,
              title: "Workers",
              subtitle: "部署与编辑函数",
              action: () => open("workers"),
            },
            {
              systemName: "doc.richtext.fill",
              color: HUE_ORANGE,
              title: "Pages",
              subtitle: "静态站点与构建",
              action: () => open("pages"),
            },
          ])}
        </VStack>

        <GlassPanel cornerRadius={22} contentInset={15} spacing={8}>
          <HStack spacing={7} alignment="center">
            <Image systemName="server.rack" font={13} foregroundStyle={INFO} />
            <Text font={13} fontWeight="semibold">存储选型速查</Text>
            <GlassPill padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}>
              <Text font={10} fontWeight="semibold" foregroundStyle={INFO}>参考</Text>
            </GlassPill>
          </HStack>
          <VStack alignment="leading" spacing={5}>
            {[
              { k: "KV", v: "高频读、低延迟键值对" },
              { k: "D1", v: "需要 SQL 查询的结构化数据" },
              { k: "R2", v: "大对象与零出口费用文件" },
            ].map(row => (
              <HStack key={row.k} spacing={8} alignment="center">
                <Text font={11} fontWeight="bold" foregroundStyle={SUCCESS} frame={{ width: 26 }}>{row.k}</Text>
                <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>{row.v}</Text>
              </HStack>
            ))}
          </VStack>
        </GlassPanel>
      </GlassCanvas>
    </VStack>
  )
}
