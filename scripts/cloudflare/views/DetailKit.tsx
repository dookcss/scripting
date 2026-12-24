import {
  Divider, Text, Button, HStack, VStack, Image, Spacer, RoundedRectangle,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import { FormStatus, type StatusType } from "./FormKit"
import {
  BORDER_SUBTLE, BRAND, LINK, STATUS_BAR_ERROR_BG, STATUS_BAR_INFO_BG,
  STATUS_BAR_SUCCESS_BG, SURFACE_CARD, TEXT_SECONDARY, TEXT_TERTIARY,
  type ColorToken,
} from "../core/theme"

export function formatDate(value?: string | null): string {
  if (!value) return "—"
  try {
    const d = new Date(value)
    if (isNaN(d.getTime())) return value
    const p = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  } catch {
    return value
  }
}

export function formatDateCompact(value?: string | null): string {
  if (!value) return ""
  try {
    const d = new Date(value)
    if (isNaN(d.getTime())) return value
    const p = (n: number) => String(n).padStart(2, "0")
    return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  } catch {
    return value
  }
}

export function truncate(s: string, max: number): string {
  if (!s) return ""
  return s.length <= max ? s : s.slice(0, max - 1) + "…"
}

export function shortId(id?: string | null, keep = 6): string {
  if (!id) return "—"
  const s = String(id)
  if (s.length <= keep * 2 + 1) return s
  return `${s.slice(0, keep)}…${s.slice(-keep)}`
}

export function listLoading(props: {
  text: string
  navigationTitle: string

  titleDisplayMode?: "inline" | "large"
}): VirtualNode {
  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
      spacing={14}
      navigationTitle={props.navigationTitle}
      navigationBarTitleDisplayMode={props.titleDisplayMode ?? "inline"}
    >
      <LoadingIcon />
      <Text font={13} foregroundStyle={TEXT_SECONDARY}>{props.text}</Text>
    </VStack>
  )
}

export function emptyRow(props: { text: string; systemName?: string }): VirtualNode {
  return (
    <HStack spacing={10}>
      <Image systemName={props.systemName ?? "tray"} foregroundStyle={TEXT_SECONDARY} />
      <Text foregroundStyle={TEXT_SECONDARY}>{props.text}</Text>
    </HStack>
  )
}

export function statusBar(props: {
  text: string
  type: StatusType
  onDismiss?: () => void
}): VirtualNode {

  if (!props.text) {
    return <VStack spacing={0} frame={{ maxWidth: "infinity", minHeight: 0, maxHeight: 0 }} />
  }
  const barBg = props.type === "success"
    ? STATUS_BAR_SUCCESS_BG
    : props.type === "error"
    ? STATUS_BAR_ERROR_BG
    : STATUS_BAR_INFO_BG
  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity" }}
      background={{
        content: (
          <VStack
            spacing={0}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background={barBg as any}
            ignoresSafeArea={{ edges: ["bottom"] }}
          />
        ),
        alignment: "center",
      }}
    >
      <Divider />
      <HStack
        spacing={8}
        alignment="center"
        frame={{ maxWidth: "infinity" }}
        padding={{ top: 10, bottom: 10, leading: 16, trailing: 14 }}
      >
        <FormStatus text={props.text} type={props.type} />
        <Spacer />
        {props.onDismiss ? (
          <Button action={props.onDismiss} buttonStyle="borderless">
            <Image systemName="xmark.circle.fill" font={15} foregroundStyle={TEXT_TERTIARY} />
          </Button>
        ) : null}
      </HStack>
    </VStack>
  )
}

export function iconBadge(props: {
  systemName: string
  color: ColorToken | any
  size?: number
  font?: number
}): VirtualNode {
  const size = props.size ?? 30
  const font = props.font ?? 15
  return (
    <HStack
      frame={{ width: size, height: size, alignment: "center" }}
      background={{ style: props.color as any, shape: { type: "rect", cornerRadius: 7 } }}
    >
      <Image
        systemName={props.systemName}
        font={font}
        foregroundStyle="#FFFFFF"
      />
    </HStack>
  )
}

export function statusBadge(text: string, color?: ColorToken | any): VirtualNode {
  const c = color ?? TEXT_SECONDARY
  const lightStr = typeof c === "object" && c && "light" in c ? c.light : (typeof c === "string" ? c : "#8E8E93")
  const bg = chipTone(lightStr)
  return (
    <HStack
      padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
      background={{ style: bg as any, shape: "capsule" }}
    >
      <Text font={11} fontWeight="semibold" foregroundStyle={c as any}>
        {text}
      </Text>
    </HStack>
  )
}

export function tagBadge(
  text: string,
  color?: ColorToken | any,
  options?: { minWidth?: number; height?: number; font?: number }
): VirtualNode {
  const c = color ?? TEXT_SECONDARY
  const lightStr = typeof c === "object" && c && "light" in c ? c.light : (typeof c === "string" ? c : "#8E8E93")
  const bg = chipTone(lightStr)
  const minWidth = options?.minWidth ?? 44
  const height = options?.height ?? 22
  const font = options?.font ?? 11
  return (
    <HStack
      frame={{ minWidth, height, alignment: "center" }}
      padding={{ leading: 5, trailing: 5 }}
      background={{ style: bg as any, shape: { type: "rect", cornerRadius: 5 } }}
    >
      <Text font={font} fontWeight="bold" foregroundStyle={c as any}>
        {text}
      </Text>
    </HStack>
  )
}

export interface HeroChip {
  text: string
  systemName?: string

  iconView?: VirtualNode
  color?: ColorToken | any

  backgroundStyle?: any
}

function chipTone(light: string): string {
  const m = /^#([0-9A-Fa-f]{6})$/.exec(light)
  if (!m) return "rgba(142, 142, 147, 0.15)"
  const n = parseInt(m[1]!, 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r}, ${g}, ${b}, 0.15)`
}

function heroChip(chip: HeroChip, key: number): VirtualNode {
  const color = chip.color ?? TEXT_SECONDARY
  const lightStr = typeof color === "object" && color && "light" in color ? color.light : (typeof color === "string" ? color : "#8E8E93")
  const bg = chip.backgroundStyle ?? chipTone(lightStr)
  return (
    <HStack
      key={key}
      spacing={4}
      padding={{ top: 2, bottom: 2, leading: 8, trailing: 8 }}
      background={{ style: bg as any, shape: "capsule" }}
    >
      {chip.iconView ? (
        chip.iconView
      ) : chip.systemName ? (
        <Image systemName={chip.systemName} font={9} foregroundStyle={color as any} />
      ) : null}
      <Text font={11} fontWeight="semibold" foregroundStyle={color as any} lineLimit={1}>
        {chip.text}
      </Text>
    </HStack>
  )
}

export interface DetailHeroProps {

  badgeSize?: number
  badgeFontSize?: number
  badgeContent?: VirtualNode
  badgeText?: string
  badgeSystemName?: string
  badgeColor?: ColorToken | any

  title?: string
  subtitle?: string

  chips?: HeroChip[]

  idRow?: {
    label: string
    value: string
    onCopy?: () => void

    openLink?: {
      url: string
      displayUrl?: string
      onOpen: () => void
    }
  }

  lines?: Array<{ label: string; value: string }>
}

export function detailHero(props: DetailHeroProps): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={props.lines && props.lines.length > 0 ? 6 : 0}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      padding={{ top: 2, bottom: 2 }}
    >

      <HStack spacing={8} alignment="center" frame={{ maxWidth: "infinity" }}>
        {props.chips && props.chips.length > 0 ? (
          <HStack spacing={6} alignment="center">
            {props.chips.map(heroChip)}
          </HStack>
        ) : null}

        <Spacer />

        {props.idRow?.openLink ? (
          <Button action={props.idRow.openLink.onOpen} buttonStyle="borderless">
            <HStack
              spacing={4}
              padding={{ top: 3, bottom: 3, leading: 7, trailing: 7 }}
              background={{ style: "rgba(10, 132, 255, 0.12)", shape: "capsule" }}
            >
              <Text font={11} fontWeight="semibold" foregroundStyle={LINK} lineLimit={1}>访问</Text>
              <Image systemName="arrow.up.forward" font={10} foregroundStyle={LINK} />
            </HStack>
          </Button>
        ) : null}

        {props.idRow && !props.idRow.openLink ? (
          <HStack
            spacing={4}
            alignment="center"
            buttonStyle="borderless"
          >
            <Text font={11} foregroundStyle={TEXT_SECONDARY}>{props.idRow.label}:</Text>
            {props.idRow.onCopy ? (
              <Button action={props.idRow.onCopy} buttonStyle="borderless">
                <HStack spacing={3}>
                  <Text font={11} fontWeight="medium" foregroundStyle={LINK} lineLimit={1}>{props.idRow.value}</Text>
                  <Image systemName="doc.on.doc" font={10} foregroundStyle={TEXT_SECONDARY} />
                </HStack>
              </Button>
            ) : (
              <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>{props.idRow.value}</Text>
            )}
          </HStack>
        ) : null}
      </HStack>

      {props.lines && props.lines.length > 0 ? (
        <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity" }} padding={{ top: 2 }}>
          {props.lines.map((row, i) => (
            <HStack key={i}>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>{row.label}</Text>
              <Spacer />
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>{row.value}</Text>
            </HStack>
          ))}
        </VStack>
      ) : null}
    </VStack>
  )
}

export function metricTile(props: {
  label: string
  value: string
  sublabel?: string
  color?: ColorToken | any
  systemName?: string
  action?: () => void
}): VirtualNode {
  const valueColorProp = props.color ? { foregroundStyle: props.color as any } : {}
  const content = (
    <VStack
      alignment="leading"
      spacing={5}
      padding={12}
      frame={{ maxWidth: "infinity" }}
      background={{ style: SURFACE_CARD, shape: { type: "rect", cornerRadius: 10 } }}
      overlay={<RoundedRectangle cornerRadius={10} stroke={BORDER_SUBTLE} />}
    >
      <HStack alignment="center" spacing={4}>
        {props.systemName ? (
          <Image
            systemName={props.systemName}
            font={11}
            foregroundStyle={props.color ?? TEXT_SECONDARY}
          />
        ) : null}
        <Text font={11} foregroundStyle={TEXT_SECONDARY}>
          {props.label}
        </Text>
      </HStack>

      <Text
        font={16}
        fontWeight="bold"
        fontDesign="rounded"
        monospacedDigit
        lineLimit={1}
        {...valueColorProp}
      >
        {props.value}
      </Text>

      {props.sublabel ? (
        <Text font={10} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
          {props.sublabel}
        </Text>
      ) : null}
    </VStack>
  )

  if (props.action) {
    return (
      <VStack frame={{ maxWidth: "infinity" }} onTapGesture={props.action} contentShape="rect">
        {content}
      </VStack>
    )
  }

  return content
}

export function terminalCard(props: {
  command: string
  title?: string
  onCopy: () => void
}): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={12}
      frame={{ maxWidth: "infinity" }}
      background={{ style: SURFACE_CARD, shape: { type: "rect", cornerRadius: 10 } }}
      overlay={<RoundedRectangle cornerRadius={10} stroke={BORDER_SUBTLE} />}
    >
      {props.title ? (
        <HStack alignment="center">
          <HStack spacing={6} alignment="center">
            <Image systemName="terminal.fill" font={12} foregroundStyle={TEXT_SECONDARY} />
            <Text font={11} fontWeight="semibold" foregroundStyle={TEXT_SECONDARY}>
              {props.title}
            </Text>
          </HStack>
          <Spacer />
          <Button action={props.onCopy} buttonStyle="borderless">
            <HStack spacing={4} alignment="center">
              <Image systemName="doc.on.doc" font={11} foregroundStyle={LINK} />
              <Text font={11} foregroundStyle={LINK}>复制</Text>
            </HStack>
          </Button>
        </HStack>
      ) : null}

      <HStack alignment="center" spacing={8}>
        <Text font={12} fontWeight="bold" foregroundStyle={BRAND}>
          $
        </Text>
        <Text
          font={12}
          foregroundStyle={TEXT_SECONDARY}
          lineLimit={2}
        >
          {props.command}
        </Text>
        {!props.title ? (
          <>
            <Spacer />
            <Button action={props.onCopy} buttonStyle="borderless">
              <Image systemName="doc.on.doc" font={14} foregroundStyle={LINK} />
            </Button>
          </>
        ) : null}
      </HStack>
    </VStack>
  )
}
