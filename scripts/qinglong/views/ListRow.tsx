import {
  Button,
  HStack,
  Image,
  Spacer,
  VStack,
  type Color,
  type VirtualNode,
} from "scripting"
import { GRAY } from "../utils/constants"

export const ROW_ICON_WIDTH = 26

export const ROW_ACTION_SPACING = 14

export const ROW_ICON_BUTTON_SIZE = 36

export type RowIcon = { symbol: string; color: Color }

export function rowIcon(props: { symbol: string; color: Color }): VirtualNode {
  return (
    <HStack frame={{ width: ROW_ICON_WIDTH, alignment: "center" }}>
      <Image systemName={props.symbol} font={18} foregroundStyle={props.color} />
    </HStack>
  )
}

export function rowChevron(): VirtualNode {
  return (
    <HStack frame={{ width: 14, alignment: "trailing" }}>
      <Image systemName="chevron.right" font={13} foregroundStyle={GRAY} />
    </HStack>
  )
}

export function rowIconButton(props: {
  symbol: string
  color?: Color
  action: () => void
  label?: string
}): VirtualNode {
  return (
    <Button
      action={props.action}
      buttonStyle="borderless"
      accessibilityLabel={props.label}
    >
      <HStack
        alignment="center"
        frame={{ width: ROW_ICON_BUTTON_SIZE, height: ROW_ICON_BUTTON_SIZE, alignment: "center" }}
        contentShape={{ kind: "interaction", shape: "rect" }}
      >
        <Image systemName={props.symbol} font={17} foregroundStyle={props.color ?? GRAY} />
      </HStack>
    </Button>
  )
}

export function listRow(props: {
  rowKey?: string | number
  icon?: RowIcon
  title?: VirtualNode
  subtitle?: VirtualNode | null

  content?: VirtualNode
  trailing?: VirtualNode | null
  chevron?: boolean

  onTap?: () => void
  spacing?: number
  verticalPadding?: number
}): VirtualNode {
  const middle =
    props.content ?? (
      <VStack alignment="leading" spacing={props.spacing ?? 2}>
        {props.title ?? null}
        {props.subtitle ?? null}
      </VStack>
    )
  const rowContent = (
    <HStack
      key={props.rowKey}
      alignment="center"
      spacing={12}
      padding={{ vertical: props.verticalPadding ?? 4 }}
      frame={{ maxWidth: "infinity" }}
      contentShape={{ kind: "interaction", shape: "rect" }}
      onTapGesture={props.onTap}
    >
      {props.icon ? rowIcon(props.icon) : null}
      {middle}
      <Spacer />
      {props.trailing ? (
        <HStack
          alignment="center"
          spacing={ROW_ACTION_SPACING}
          buttonStyle="borderless"
          onTapGesture={() => {}}
        >
          {props.trailing}
        </HStack>
      ) : null}
      {props.chevron ? rowChevron() : null}
    </HStack>
  )
  return rowContent
}
