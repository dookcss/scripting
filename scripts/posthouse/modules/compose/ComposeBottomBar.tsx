import {
  Button,
  HStack,
  Image,
  Menu,
  ProgressView,
  Spacer,
  Text,
  VStack,
} from "scripting"
import type { DraftRewriteMode } from "../../ai"
import { ComposeToolbar } from "./ComposeToolbar"

type ComposeBottomBarProps = {
  markdownEnabled: boolean
  previewMode: boolean
  aiBusy: boolean
  aiMode: DraftRewriteMode | null
  hasAiUndo: boolean
  attachmentCount: number
  onPickFiles: () => void
  onPickPhotos: () => void
  onToggleMarkdown: () => void
  onInsertSnippet: (snippet: string, block: boolean) => void
  onAiRewrite: (mode: DraftRewriteMode) => void
  onPickAiTone: () => void
  onUndoAi: () => void
  onDismissAiUndo: () => void
}

const MODE_LABELS: Record<DraftRewriteMode, string> = {
  polish: "润色中…",
  continue: "续写中…",
  format: "排版中…",
  shorten: "精简中…",
  formal: "调语中…",
  friendly: "调语中…",
  assertive: "调语中…",
  gentle: "调语中…",
}

export function ComposeBottomBar({
  markdownEnabled,
  previewMode,
  aiBusy,
  aiMode,
  hasAiUndo,
  attachmentCount,
  onPickFiles,
  onPickPhotos,
  onToggleMarkdown,
  onInsertSnippet,
  onAiRewrite,
  onPickAiTone,
  onUndoAi,
  onDismissAiUndo,
}: ComposeBottomBarProps) {
  return (
    <VStack
      spacing={8}
      padding={{ horizontal: 16, top: 4, bottom: 8 }}
      frame={{ maxWidth: "infinity" }}
    >

      {hasAiUndo ? (
        <HStack
          spacing={10}
          alignment="center"
          padding={{ horizontal: 14, vertical: 7 }}
          buttonStyle="borderless"
          background={{
            style: "secondarySystemGroupedBackground",
            shape: { type: "capsule", style: "continuous" },
          }}
          shadow={{ color: "rgba(0,0,0,0.06)", radius: 10, x: 0, y: 3 }}
        >
          <Image systemName="sparkles" font={13} foregroundStyle="systemBlue" />
          <Text font={13} foregroundStyle="label">
            已应用 AI 改写
          </Text>
          <Button action={onUndoAi}>
            <Text font={13} fontWeight="semibold" foregroundStyle="systemBlue">
              撤销还原
            </Text>
          </Button>
          <Button accessibilityLabel="关闭撤回提示" action={onDismissAiUndo}>
            <Image
              systemName="xmark"
              font={11}
              foregroundStyle="secondaryLabel"
            />
          </Button>
        </HStack>
      ) : null}

      {markdownEnabled && !previewMode ? (
        <VStack
          padding={{ horizontal: 4, vertical: 2 }}
          background={{
            style: "secondarySystemGroupedBackground",
            shape: { type: "capsule", style: "continuous" },
          }}
          shadow={{ color: "rgba(0,0,0,0.06)", radius: 10, x: 0, y: 3 }}
        >
          <ComposeToolbar onInsert={onInsertSnippet} />
        </VStack>
      ) : null}

      <HStack
        spacing={10}
        padding={{ horizontal: 14, vertical: 9 }}
        alignment="center"
        buttonStyle="borderless"
        frame={{ maxWidth: "infinity" }}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "capsule", style: "continuous" },
        }}
        shadow={{ color: "rgba(0,0,0,0.08)", radius: 14, x: 0, y: 4 }}
      >
        <Menu
          label={
            <HStack spacing={5} alignment="center">
              <Image
                systemName={attachmentCount > 0 ? "paperclip.circle.fill" : "paperclip"}
                font={15}
                foregroundStyle={attachmentCount > 0 ? "systemBlue" : "secondaryLabel"}
              />
              <Text
                font={15}
                fontWeight={attachmentCount > 0 ? "semibold" : "regular"}
                foregroundStyle={attachmentCount > 0 ? "systemBlue" : "secondaryLabel"}
              >
                {attachmentCount > 0 ? `附件 ${attachmentCount}` : "附件"}
              </Text>
            </HStack>
          }
        >
          <Button
            title="选择文件"
            systemImage="doc"
            action={onPickFiles}
          />
          <Button
            title="从相册选图"
            systemImage="photo.on.rectangle"
            action={onPickPhotos}
          />
        </Menu>

        <Button
          accessibilityLabel={markdownEnabled ? "关闭富文本排版" : "开启富文本排版"}
          action={onToggleMarkdown}
        >
          <HStack
            spacing={5}
            padding={{ horizontal: 10, vertical: 5 }}
            alignment="center"
            {...(markdownEnabled
              ? {
                  background: {
                    style: "rgba(0,122,255,0.14)",
                    shape: { type: "capsule" as const, style: "continuous" as const },
                  },
                }
              : {})}
          >
            <Image
              systemName="doc.richtext"
              font={15}
              foregroundStyle={markdownEnabled ? "systemBlue" : "secondaryLabel"}
            />
            <Text
              font={15}
              fontWeight={markdownEnabled ? "semibold" : "regular"}
              foregroundStyle={markdownEnabled ? "systemBlue" : "secondaryLabel"}
            >
              富文本
            </Text>
          </HStack>
        </Button>

        <Spacer />

        {aiBusy ? (
          <HStack
            spacing={6}
            alignment="center"
            padding={{ horizontal: 12, vertical: 5 }}
            background={{
              style: "rgba(255,149,0,0.14)",
              shape: { type: "capsule", style: "continuous" },
            }}
          >
            <ProgressView progressViewStyle="circular" />
            <Text font={13} fontWeight="semibold" foregroundStyle="systemOrange">
              {aiMode ? MODE_LABELS[aiMode] : "AI 处理中…"}
            </Text>
          </HStack>
        ) : (
          <Menu
            label={
              <HStack
                spacing={5}
                alignment="center"
                padding={{ horizontal: 10, vertical: 5 }}
                background={{
                  style: "rgba(0,122,255,0.12)",
                  shape: { type: "capsule", style: "continuous" },
                }}
              >
                <Image
                  systemName="sparkles"
                  font={14}
                  foregroundStyle="systemBlue"
                />
                <Text font={14} fontWeight="semibold" foregroundStyle="systemBlue">
                  AI 写作
                </Text>
              </HStack>
            }
          >
            <Button
              title="智能润色"
              systemImage="sparkles"
              action={() => onAiRewrite("polish")}
            />
            <Button
              title="智能续写"
              systemImage="text.append"
              action={() => onAiRewrite("continue")}
            />
            <Button
              title="整理排版"
              systemImage="text.alignleft"
              action={() => onAiRewrite("format")}
            />
            <Button
              title="精简浓缩"
              systemImage="scissors"
              action={() => onAiRewrite("shorten")}
            />
            <Button
              title="调整语气…"
              systemImage="face.smiling"
              action={onPickAiTone}
            />
          </Menu>
        )}
      </HStack>
    </VStack>
  )
}
