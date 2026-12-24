import {
  Button,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
} from "scripting"
import type { Color } from "scripting"
import type { BatchAction } from "./mailListState"

type MailSelectionBarProps = {
  selectedCount: number
  allSelected: boolean
  hasUnreadSelected: boolean
  hasReadSelected: boolean
  batchAction: BatchAction | null
  onToggleSelectAll: () => void
  onMarkRead: () => void
  onMarkUnread: () => void
  onDelete: () => void
}

const BUSY_LABEL: Record<BatchAction, string> = {
  deleting: "删除中…",
  markingRead: "标已读中…",
  markingUnread: "标未读中…",
}

function BarButton({
  systemImage,
  title,
  tint,
  dimmed,
  action,
}: {
  systemImage: string
  title: string
  tint: Color
  dimmed: boolean
  action: () => void
}) {
  const color: Color = dimmed ? "tertiaryLabel" : tint

  return (
    <Button
      buttonStyle="borderless"
      accessibilityLabel={title}
      action={action}
    >
      <HStack spacing={4} padding={{ horizontal: 4, vertical: 4 }} alignment="center">
        <Image systemName={systemImage} font={15} foregroundStyle={color} />
        <Text
          font={14}
          fontWeight="medium"
          foregroundStyle={color}
          lineLimit={1}
          fixedSize={{ horizontal: true, vertical: false }}
        >
          {title}
        </Text>
      </HStack>
    </Button>
  )
}

export function MailSelectionBar({
  selectedCount,
  allSelected,
  hasUnreadSelected,
  hasReadSelected,
  batchAction,
  onToggleSelectAll,
  onMarkRead,
  onMarkUnread,
  onDelete,
}: MailSelectionBarProps) {
  const hasSelection = selectedCount > 0
  const busy = batchAction !== null

  const handleToggleSelectAll = () => {
    if (busy) return
    onToggleSelectAll()
  }

  const handleMarkRead = () => {
    if (!hasUnreadSelected || busy) return
    onMarkRead()
  }

  const handleMarkUnread = () => {
    if (!hasReadSelected || busy) return
    onMarkUnread()
  }

  const handleDelete = () => {
    if (!hasSelection || busy) return
    onDelete()
  }

  return (
    <VStack
      padding={{ horizontal: 16, vertical: 8 }}
      frame={{ maxWidth: "infinity" }}
    >
      <HStack
        spacing={10}
        padding={{ horizontal: 14, vertical: 10 }}
        alignment="center"
        frame={{ maxWidth: "infinity" }}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "capsule", style: "continuous" },
        }}
        shadow={{ color: "rgba(0,0,0,0.10)", radius: 14, x: 0, y: 4 }}
      >
        <BarButton
          systemImage={allSelected ? "checkmark.circle.fill" : "checkmark.circle"}
          title={allSelected ? "全不选" : "全选"}
          tint="systemBlue"
          dimmed={busy}
          action={handleToggleSelectAll}
        />

        <Spacer />

        {busy && batchAction ? (
          <HStack spacing={6} alignment="center">
            <ProgressView progressViewStyle="circular" />
            <Text font={14} foregroundStyle="secondaryLabel">
              {BUSY_LABEL[batchAction]}
            </Text>
          </HStack>
        ) : (
          <HStack spacing={10} alignment="center">
            <BarButton
              systemImage="envelope.open"
              title="已读"
              tint="systemBlue"
              dimmed={!hasUnreadSelected}
              action={handleMarkRead}
            />
            <BarButton
              systemImage="envelope.badge"
              title="未读"
              tint="systemBlue"
              dimmed={!hasReadSelected}
              action={handleMarkUnread}
            />
            <BarButton
              systemImage="trash"
              title={hasSelection ? `删除 (${selectedCount})` : "删除"}
              tint="systemRed"
              dimmed={!hasSelection}
              action={handleDelete}
            />
          </HStack>
        )}
      </HStack>
    </VStack>
  )
}
