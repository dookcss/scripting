import {
  List, Section, VStack,
  useState,
  type VirtualNode,
} from "scripting"
import { HUE_SKY, INFO, SUCCESS } from "../core/theme"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, featuredEntryCard } from "./BentoKit"
import { D1View } from "./D1View"
import { KVsView } from "./KVsView"
import { R2View } from "./R2View"
import { glassListProps } from "./glass"

type StorageRoute = "kv" | "d1" | "r2"

export function StorageView(): VirtualNode {
  const [route, setRoute] = useState<StorageRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function open(target: StorageRoute) {
    setRouteKey(k => k + 1)
    setRoute(target)
  }

  return (
    <List
      navigationTitle="边缘存储"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      navigationDestination={{
        content: route === "kv"
          ? <KVsView key={routeKey} />
          : route === "d1"
          ? <D1View key={routeKey} />
          : route === "r2"
          ? <R2View key={routeKey} />
          : <VStack />,
        isPresented: route !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setRoute(null)
        },
      }}
    >
      <Section title="键值与结构化数据">
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {featuredEntryCard({
            systemName: "server.rack",
            color: INFO,
            title: "KV 键值存储",
            subtitle: "全球低延迟边缘键值对 · 命名空间与 TTL 管理",
            tag: "KV",
            action: () => open("kv"),
          })}
          {featuredEntryCard({
            systemName: "cylinder.split.1x2",
            color: SUCCESS,
            title: "D1 数据库",
            subtitle: "边缘 Serverless SQLite · 内置 SQL 控制台与表预览",
            tag: "SQL",
            action: () => open("d1"),
          })}
        </VStack>
      </Section>

      <Section title="对象与文件存储">
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {featuredEntryCard({
            systemName: "externaldrive.fill",
            color: HUE_SKY,
            title: "R2 对象存储",
            subtitle: "零出口费用 S3 兼容存储桶 · 目录浏览与文本编辑",
            tag: "S3",
            action: () => open("r2"),
          })}
        </VStack>
      </Section>
    </List>
  )
}
