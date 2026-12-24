import { HStack, ProgressView, Spacer, Text, type VirtualNode } from "scripting"
import { GRAY } from "../utils/constants"

export function Loading(props: { text?: string }): VirtualNode {
  return (
    <HStack alignment="center" spacing={10} padding={{ vertical: 12 }}>
      <Spacer />
      <ProgressView progressViewStyle="circular" />
      <Text font={14} foregroundStyle={GRAY}>
        {props.text ?? "加载中"}
      </Text>
      <Spacer />
    </HStack>
  )
}
