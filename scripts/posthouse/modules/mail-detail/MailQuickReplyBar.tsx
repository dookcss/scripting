import {
  Button,
  HStack,
  Image,
  Menu,
  ProgressView,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
} from "scripting"
import type { Color } from "scripting"
import { glassCapsuleProps } from "../../common"
import type { MailAiTask } from "./useMailDetailController"

export type MailThreadActionChipsProps = {
  flagged: boolean
  showingTranslation: boolean
  activeAiTask: MailAiTask | null
  onSummarize: () => void
  onTranslate: () => void
  onSuggestReplies: () => void
  onExtractTasks: () => void
  onToggleFlagged: () => void
  onDelete: () => void
  onSwitchSingleView: () => void
}

type MailQuickReplyBarProps = {
  replyTargetLabel: string
  text: string
  sending: boolean
  onTextChanged: (value: string) => void
  onSend: () => void
  onForward: () => void
  onReplyAll: () => void
  onExpandCompose: () => void
  onRefreshThread: () => void
}

const ACTION_CHIP_HEIGHT = 32
const ACTION_BAR_HEIGHT = 46
const TRAY_BUTTON_WIDTH = 34
const TRAY_BUTTON_HEIGHT = 38
const TRAY_ICON_BOX_HEIGHT = 20

function renderActionChip(
  label: string,
  systemImage: string,
  tint: Color,
  loading: boolean,
  onTap: () => void,
) {
  return (
    <Button buttonStyle="plain" action={onTap}>
      <HStack
        spacing={5}
        alignment="center"
        padding={{ horizontal: 12 }}
        frame={{ height: ACTION_CHIP_HEIGHT }}
        {...glassCapsuleProps("thickMaterial", true)}
      >
        <HStack alignment="center" frame={{ width: 15, height: 15 }}>
          {loading ? (
            <ProgressView controlSize="mini" />
          ) : (
            <Image systemName={systemImage} font={13} foregroundStyle={tint} />
          )}
        </HStack>
        <Text
          font={13}
          fontWeight="medium"
          foregroundStyle="label"
          lineLimit={1}
          fixedSize={true}
        >
          {label}
        </Text>
      </HStack>
    </Button>
  )
}

function renderTrayIconLabel(systemImage: string, label: string) {
  return (
    <VStack
      alignment="center"
      spacing={2}
      frame={{ width: TRAY_BUTTON_WIDTH, height: TRAY_BUTTON_HEIGHT }}
    >
      <HStack alignment="center" frame={{ width: 22, height: TRAY_ICON_BOX_HEIGHT }}>
        <Image systemName={systemImage} font={16} foregroundStyle="label" />
      </HStack>
      <Text
        font={10}
        foregroundStyle="secondaryLabel"
        lineLimit={1}
        fixedSize={true}
      >
        {label}
      </Text>
    </VStack>
  )
}

export function MailThreadActionChips({
  flagged,
  showingTranslation,
  activeAiTask,
  onSummarize,
  onTranslate,
  onSuggestReplies,
  onExtractTasks,
  onToggleFlagged,
  onDelete,
  onSwitchSingleView,
}: MailThreadActionChipsProps) {
  const aiMenuBusy =
    activeAiTask === "summary" ||
    activeAiTask === "reply" ||
    activeAiTask === "tasks"

  return (
    <ScrollView
      axes="horizontal"
      scrollIndicator="hidden"
      frame={{ height: ACTION_BAR_HEIGHT }}
    >
      <HStack
        spacing={8}
        alignment="center"
        padding={{ horizontal: 14, top: 6, bottom: 8 }}
      >
        <Menu
          label={
            <HStack
              spacing={5}
              alignment="center"
              padding={{ horizontal: 12 }}
              frame={{ height: ACTION_CHIP_HEIGHT }}
              {...glassCapsuleProps("thickMaterial", true)}
            >
              <HStack alignment="center" frame={{ width: 15, height: 15 }}>
                {aiMenuBusy ? (
                  <ProgressView controlSize="mini" />
                ) : (
                  <Image
                    systemName="sparkles"
                    font={13}
                    foregroundStyle="systemBlue"
                  />
                )}
              </HStack>
              <Text
                font={13}
                fontWeight="semibold"
                foregroundStyle="label"
                lineLimit={1}
                fixedSize={true}
              >
                AI
              </Text>
            </HStack>
          }
        >
          <Button
            title="智能总结"
            systemImage="sparkles"
            action={onSummarize}
          />
          <Button
            title="智能回复"
            systemImage="text.bubble"
            action={onSuggestReplies}
          />
          <Button
            title="提取待办"
            systemImage="checklist"
            action={onExtractTasks}
          />
        </Menu>

        {renderActionChip(
          showingTranslation ? "原文" : "翻译",
          showingTranslation ? "arrow.uturn.left" : "globe",
          "label",
          activeAiTask === "translate",
          onTranslate,
        )}

        {renderActionChip(
          flagged ? "已星标" : "星标",
          flagged ? "star.fill" : "star",
          flagged ? "systemOrange" : "label",
          false,
          onToggleFlagged,
        )}

        {renderActionChip(
          "删除",
          "trash",
          "systemRed",
          false,
          onDelete,
        )}

        {renderActionChip(
          "单封原件",
          "doc.text",
          "label",
          false,
          onSwitchSingleView,
        )}
      </HStack>
    </ScrollView>
  )
}

export function MailQuickReplyBar({
  replyTargetLabel,
  text,
  sending,
  onTextChanged,
  onSend,
  onForward,
  onReplyAll,
  onExpandCompose,
  onRefreshThread,
}: MailQuickReplyBarProps) {
  const hasDraftText = text.trim().length > 0
  const canSend = hasDraftText && !sending

  const handleSendTap = () => {
    if (!canSend) return
    onSend()
  }

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity" }}
      padding={{ horizontal: 14, top: 10, bottom: 10 }}
      background={{
        alignment: "top",
        content: (
          <VStack
            spacing={0}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background={{
              style: "secondarySystemGroupedBackground",
              shape: { type: "rect", cornerRadius: 20, style: "continuous" },
            }}
            shadow={{ color: "rgba(0,0,0,0.04)", radius: 8, x: 0, y: -2 }}
            ignoresSafeArea={{ edges: "bottom" }}
          />
        ),
      }}
    >
      <HStack alignment="center" spacing={12}>
        <HStack
          alignment="center"
          spacing={7}
          padding={{ horizontal: 13, vertical: 9 }}
          frame={{ maxWidth: "infinity", minHeight: 38 }}
          background={{
            style: "tertiarySystemGroupedBackground",
            shape: { type: "rect", cornerRadius: 19, style: "continuous" },
          }}
        >
          <Image
            systemName="arrowshape.turn.up.left"
            font={13}
            foregroundStyle="tertiaryLabel"
          />
          <TextField
            title="回复"
            prompt={`回复: ${replyTargetLabel}`}
            axis="vertical"
            lineLimit={{ min: 1, max: 4 }}
            value={text}
            onChanged={onTextChanged}
            submitLabel="send"
            onSubmit={handleSendTap}
            font={15}
            foregroundStyle="label"
          />
          <Spacer minLength={0} />
        </HStack>

        {hasDraftText || sending ? (
          <Button
            buttonStyle="plain"
            accessibilityLabel="发送回复"
            action={handleSendTap}
          >
            <HStack
              alignment="center"
              frame={{ width: 36, height: 36 }}
              background={{
                style: canSend ? "systemBlue" : "tertiarySystemFill",
                shape: { type: "rect", cornerRadius: 18, style: "continuous" },
              }}
            >
              {sending ? (
                <ProgressView controlSize="small" tint="white" />
              ) : (
                <Image
                  systemName="arrow.up"
                  font={15}
                  fontWeight="bold"
                  foregroundStyle="white"
                />
              )}
            </HStack>
          </Button>
        ) : (
          <HStack spacing={10} alignment="center">
            <Button
              buttonStyle="plain"
              accessibilityLabel="转发"
              action={onForward}
            >
              {renderTrayIconLabel("arrowshape.turn.up.right", "转发")}
            </Button>

            <Menu label={renderTrayIconLabel("ellipsis", "更多")}>
              <Button
                title="全部回复"
                systemImage="arrowshape.turn.up.left.2"
                action={onReplyAll}
              />
              <Button
                title="完整写信页"
                systemImage="arrow.up.left.and.arrow.down.right"
                action={onExpandCompose}
              />
              <Button
                title="刷新往来"
                systemImage="arrow.clockwise"
                action={onRefreshThread}
              />
            </Menu>
          </HStack>
        )}
      </HStack>
    </VStack>
  )
}
