import { Divider, HStack, ProgressView, Text, VStack } from "scripting"
import type { ComposeSendStage } from "./useComposeController"

type ComposeSendProgressProps = {
  stage: ComposeSendStage
}

export function ComposeSendProgress({ stage }: ComposeSendProgressProps) {
  const title = stage === "encodingAttachments" ? "正在处理附件" : "正在发送邮件"
  const detail =
    stage === "encodingAttachments"
      ? "正在读取并编码附件，请稍候…"
      : "正在连接邮件服务器并投递，请保持此页面开启…"

  return (
    <VStack spacing={0} frame={{ maxWidth: "infinity" }} background="barMaterial">
      <HStack
        spacing={12}
        padding={{ horizontal: 16, vertical: 12 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <ProgressView progressViewStyle="circular" />
        <VStack alignment="leading" spacing={3}>
          <Text font={14} fontWeight="semibold">
            {title}
          </Text>
          <Text font={12} foregroundStyle="secondaryLabel">
            {detail}
          </Text>
        </VStack>
      </HStack>

      <Divider />
    </VStack>
  )
}
