import { Button, HStack, Image, ProgressView, Spacer, Text, VStack } from "scripting"
import type { AppError, AppErrorKind } from "../result/appResult"
import { isRetryable, needsConfiguration } from "../result/appResult"

const ICON_FONT = 30
const CONTENT_SPACING = 12
const BLOCK_PADDING = { vertical: 26, horizontal: 20 } as const
const ACTION_SPACING = 12

const ERROR_ICONS: Record<AppErrorKind, string> = {
  validation: "exclamationmark.circle",
  notConfigured: "gearshape",
  auth: "lock.circle",
  network: "wifi.exclamationmark",
  timeout: "clock.arrow.circlepath",
  server: "externaldrive.badge.exclamationmark",
  notFound: "questionmark.circle",
  permission: "hand.raised",
  cancelled: "xmark.circle",
  unknown: "exclamationmark.triangle",
}

type ErrorStateViewProps = {
  title?: string
  error: AppError
  onRetry?: () => void

  onConfigure?: () => void
}

export function ErrorStateView({
  title = "加载失败",
  error,
  onRetry,
  onConfigure,
}: ErrorStateViewProps) {

  const retryAction = onRetry != null && isRetryable(error) ? onRetry : null
  const configureAction =
    onConfigure != null && needsConfiguration(error) ? onConfigure : null

  return (
    <VStack
      alignment="center"
      spacing={CONTENT_SPACING}
      padding={BLOCK_PADDING}
      frame={{ maxWidth: "infinity" }}
    >
      <Image
        systemName={ERROR_ICONS[error.kind]}
        font={ICON_FONT}
        foregroundStyle="systemOrange"
      />
      <Text fontWeight="semibold">{title}</Text>
      <Text font={14} foregroundStyle="secondaryLabel" multilineTextAlignment="center">
        {error.message}
      </Text>

      {retryAction || configureAction ? (
        <HStack spacing={ACTION_SPACING} buttonStyle="bordered">
          {configureAction ? (
            <Button title="前往设置" systemImage="gearshape" action={configureAction} />
          ) : null}
          {retryAction ? (
            <Button title="重试" systemImage="arrow.clockwise" action={retryAction} />
          ) : null}
        </HStack>
      ) : null}
    </VStack>
  )
}

type LoadingStateViewProps = {
  message?: string

  fills?: boolean
}

export function LoadingStateView({
  message = "正在加载…",
  fills = false,
}: LoadingStateViewProps) {
  const content = (
    <VStack alignment="center" spacing={CONTENT_SPACING} padding={BLOCK_PADDING}>
      <ProgressView />
      <Text font={15} foregroundStyle="secondaryLabel">
        {message}
      </Text>
    </VStack>
  )

  if (!fills) return content

  return (
    <VStack
      alignment="center"
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <Spacer />
      {content}
      <Spacer />
    </VStack>
  )
}

type EmptyStateViewProps = {
  systemImage?: string
  title: string
  description?: string

  actionTitle?: string
  actionSystemImage?: string
  onAction?: () => void
}

export function EmptyStateView({
  systemImage = "tray",
  title,
  description,
  actionTitle,
  actionSystemImage,
  onAction,
}: EmptyStateViewProps) {
  const action = actionTitle && onAction ? onAction : null

  return (
    <VStack
      alignment="center"
      spacing={CONTENT_SPACING}
      padding={BLOCK_PADDING}
      frame={{ maxWidth: "infinity" }}
    >
      <Image systemName={systemImage} font={ICON_FONT} foregroundStyle="tertiaryLabel" />
      <Text font={15} fontWeight="medium">
        {title}
      </Text>
      {description ? (
        <Text font={13} foregroundStyle="secondaryLabel" multilineTextAlignment="center">
          {description}
        </Text>
      ) : null}
      {action ? (
        <HStack buttonStyle="bordered">
          <Button
            title={actionTitle ?? ""}
            systemImage={actionSystemImage}
            action={action}
          />
        </HStack>
      ) : null}
    </VStack>
  )
}
