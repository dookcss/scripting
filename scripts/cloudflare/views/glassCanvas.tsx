import {
  HStack, Image, LazyVGrid, ScrollView, Spacer, Text, VStack,
  type GridItem, type VirtualNode,
} from "scripting"
import { BRAND, DANGER, HUE_ORANGE, HUE_PURPLE, HUE_SKY, INFO, SUCCESS, TEXT_SECONDARY, TEXT_TERTIARY } from "../core/theme"
import {
  GlassPanel, GlassPill, glassListProps, glassSectionHeader,
  type AmbientMood, type NodeChild,
} from "./glass"
import { hapticSelect } from "./haptics"

const GLASS_CARD_GAP = 10
const GLASS_CARD_COLUMNS: GridItem[] = [
  { size: { type: "flexible", min: 0 }, spacing: GLASS_CARD_GAP, alignment: "top" },
  { size: { type: "flexible", min: 0 }, alignment: "top" },
]

export function glassTwoColumnGrid(cards: VirtualNode[]): VirtualNode {
  return (
    <LazyVGrid columns={GLASS_CARD_COLUMNS} spacing={GLASS_CARD_GAP} frame={{ maxWidth: "infinity" }}>
      {cards}
    </LazyVGrid>
  )
}

export interface ServiceTileSpec {
  systemName: string
  color: any
  title: string
  subtitle: string
  tag?: string
  action: () => void
}

export function glassWideEntry(props: ServiceTileSpec): VirtualNode {
  return (
    <GlassPanel
      cornerRadius={24}
      contentInset={16}
      spacing={10}
      onTap={() => {
        hapticSelect()
        props.action()
      }}
    >
      <HStack spacing={12} alignment="center" frame={{ maxWidth: "infinity" }}>
        <HStack
          frame={{ width: 44, height: 44, alignment: "center" }}
          background={{ style: props.color as any, shape: { type: "rect", cornerRadius: 14 } }}
        >
          <Image systemName={props.systemName} font={20} foregroundStyle="#FFFFFF" />
        </HStack>
        <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={7} alignment="center">
            <Text font={15} fontWeight="bold" lineLimit={1}>{props.title}</Text>
            {props.tag ? (
              <GlassPill padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}>
                <Text font={10} fontWeight="semibold" foregroundStyle={props.color}>{props.tag}</Text>
              </GlassPill>
            ) : null}
          </HStack>
          <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={2}>{props.subtitle}</Text>
        </VStack>
        <Image systemName="chevron.right" font={12} foregroundStyle={TEXT_TERTIARY} />
      </HStack>
    </GlassPanel>
  )
}

export function glassServiceGrid(entries: ServiceTileSpec[]): VirtualNode {
  return glassTwoColumnGrid(entries.map(entry => (
    <GlassPanel
      key={entry.title}
      cornerRadius={22}
      contentInset={14}
      spacing={10}
      onTap={() => {
        hapticSelect()
        entry.action()
      }}
    >
      <VStack
        alignment="leading"
        spacing={10}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <HStack spacing={8} alignment="center">
          <HStack
            frame={{ width: 34, height: 34, alignment: "center" }}
            background={{ style: entry.color as any, shape: { type: "rect", cornerRadius: 11 } }}
          >
            <Image systemName={entry.systemName} font={16} foregroundStyle="#FFFFFF" />
          </HStack>
          <Spacer />
          <Image systemName="chevron.right" font={11} foregroundStyle={TEXT_TERTIARY} />
        </HStack>
        <VStack alignment="leading" spacing={2}>
          <Text font={14} fontWeight="bold" lineLimit={1}>{entry.title}</Text>
          <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>{entry.subtitle}</Text>
        </VStack>
      </VStack>
    </GlassPanel>
  )))
}

export function GlassCanvas(props: {
  children: NodeChild
  bottomPadding?: number
  mood?: AmbientMood
}): VirtualNode {
  return (
    <ScrollView
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      scrollIndicator="hidden"
      scrollContentBackground="hidden"
      {...glassListProps(props.mood)}
    >
      <VStack
        spacing={18}
        padding={{ top: 8, bottom: props.bottomPadding ?? 96, leading: 16, trailing: 16 }}
        frame={{ maxWidth: "infinity" }}
      >
        {props.children}
      </VStack>
    </ScrollView>
  )
}

export function glassCanvasTitle(props: {
  title: string
  subtitle?: string
}): VirtualNode {
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={22} fontWeight="bold" lineLimit={1}>{props.title}</Text>
      {props.subtitle ? (
        <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={2}>{props.subtitle}</Text>
      ) : null}
    </VStack>
  )
}

export { glassSectionHeader, BRAND, DANGER, HUE_ORANGE, HUE_PURPLE, HUE_SKY, INFO, SUCCESS }
