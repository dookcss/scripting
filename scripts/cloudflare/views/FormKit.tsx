import {
  Text, TextField, SecureField, Button, HStack, VStack, Image, Spacer,
  type VirtualNode,
} from "scripting"
import { BRAND, DANGER, DANGER_STRONG, INFO, SUCCESS, WARNING } from "../core/theme"

export interface FormFieldProps {
  label: string
  value: string
  onChanged: (v: string) => void
  prompt?: string

  mono?: boolean

  secure?: boolean

  trailing?: VirtualNode

  lines?: { min: number; max: number }

  note?: string
}

export function FormField(props: FormFieldProps): VirtualNode {
  const monoProps = props.mono
    ? {
        font: 13 as const,
        fontDesign: "monospaced" as const,
        autocorrectionDisabled: true,
        textInputAutocapitalization: "never" as const,
      }
    : {}
  const multiLineProps = props.lines
    ? { axis: "vertical" as const, lineLimit: props.lines }
    : {}

  return (
    <VStack alignment="leading" spacing={4}>
      <HStack spacing={6} alignment="center">
        <Text font={12} fontWeight="medium" foregroundStyle="secondaryLabel">
          {props.label}
        </Text>
        {props.note ? (
          <Text font={11} foregroundStyle="tertiaryLabel">{props.note}</Text>
        ) : null}
        <Spacer />
        {props.trailing ?? null}
      </HStack>
      {props.secure ? (
        <SecureField
          title=""
          value={props.value}
          onChanged={props.onChanged}
          prompt={props.prompt}
          {...monoProps}
        />
      ) : (
        <TextField
          title=""
          value={props.value}
          onChanged={props.onChanged}
          prompt={props.prompt}
          {...multiLineProps}
          {...monoProps}
        />
      )}
    </VStack>
  )
}

export interface FormGroupHeaderProps {
  title: string

  index?: number

  onRemove?: () => void
  removeTitle?: string
}

export function FormGroupHeader(props: FormGroupHeaderProps): VirtualNode {
  return (
    <HStack spacing={6}>
      {props.index != null ? (
        <HStack
          frame={{ width: 18, height: 18, alignment: "center" }}
          background={BRAND}
          clipShape={{ type: "capsule", style: "circular" }}
        >
          <Text font={10} fontWeight="bold" foregroundStyle="white">
            {props.index}
          </Text>
        </HStack>
      ) : null}
      <Text font={12} fontWeight="semibold" foregroundStyle="secondaryLabel">
        {props.title}
      </Text>
      <Spacer />
      {props.onRemove ? (
        <Button action={props.onRemove} buttonStyle="borderless">
          <HStack spacing={3}>
            <Image systemName="minus.circle.fill" font={12} foregroundStyle={DANGER_STRONG} />
            <Text font={12} foregroundStyle={DANGER_STRONG}>{props.removeTitle ?? "移除"}</Text>
          </HStack>
        </Button>
      ) : null}
    </HStack>
  )
}

export function FormAddButton(props: {
  title: string
  action: () => void
  systemName?: string
}): VirtualNode {
  return (
    <Button action={props.action} buttonStyle="borderless">
      <HStack spacing={6}>
        <Image systemName={props.systemName ?? "plus.circle.fill"} font={16} foregroundStyle={BRAND} />
        <Text font={14} fontWeight="medium" foregroundStyle={BRAND}>{props.title}</Text>
        <Spacer />
      </HStack>
    </Button>
  )
}

export function FormHint(props: { text: string; warning?: boolean }): VirtualNode {
  return (
    <HStack spacing={5} alignment="top">
      <Image
        systemName={props.warning ? "exclamationmark.triangle.fill" : "info.circle"}
        font={10}
        foregroundStyle={props.warning ? (WARNING as any) : "tertiaryLabel"}
      />
      <Text font={11} foregroundStyle="secondaryLabel">{props.text}</Text>
    </HStack>
  )
}

export function FormCodePreview(props: { label: string; code: string; empty: string }): VirtualNode {
  const has = !!props.code
  return (
    <VStack alignment="leading" spacing={4}>
      <Text font={12} fontWeight="medium" foregroundStyle="secondaryLabel">{props.label}</Text>
      <Text
        font={12}
        fontDesign="monospaced"
        foregroundStyle={has ? "label" : "tertiaryLabel"}
      >
        {has ? props.code : props.empty}
      </Text>
    </VStack>
  )
}

export function FormActions(props: {
  submitTitle: string
  onSubmit: () => void
  onCancel: () => void
  cancelTitle?: string
  systemName?: string
}): VirtualNode {
  return (
    <HStack spacing={12}>
      <Button action={props.onCancel} buttonStyle="borderless">
        <HStack
          spacing={4}
          padding={{ top: 10, bottom: 10, leading: 16, trailing: 16 }}
          background="secondarySystemFill"
          clipShape={{ type: "capsule", style: "circular" }}
        >
          <Spacer />
          <Text font={14} fontWeight="medium" foregroundStyle="secondaryLabel">
            {props.cancelTitle ?? "取消"}
          </Text>
          <Spacer />
        </HStack>
      </Button>

      <Button action={props.onSubmit} buttonStyle="borderless">
        <HStack
          spacing={6}
          padding={{ top: 10, bottom: 10, leading: 16, trailing: 16 }}
          background={BRAND}
          clipShape={{ type: "capsule", style: "circular" }}
        >
          <Spacer />
          <Image
            systemName={props.systemName ?? "plus.circle.fill"}
            font={13}
            fontWeight="bold"
            foregroundStyle="white"
          />
          <Text font={14} fontWeight="semibold" foregroundStyle="white">
            {props.submitTitle}
          </Text>
          <Spacer />
        </HStack>
      </Button>
    </HStack>
  )
}

export type StatusType = "success" | "error" | "info"

export function FormStatus(props: { text: string; type: StatusType }): VirtualNode {
  const icon =
    props.type === "success"
      ? "checkmark.circle.fill"
      : props.type === "error"
      ? "xmark.circle.fill"
      : "info.circle.fill"
  const color = props.type === "success" ? SUCCESS : props.type === "error" ? DANGER : INFO
  return (
    <HStack spacing={10} alignment="top">
      <Image systemName={icon} foregroundStyle={color} />
      <Text font={13} foregroundStyle="label">{props.text}</Text>
      <Spacer />
    </HStack>
  )
}
