import { Button, HStack, Image, Menu, Spacer, Text, VStack, type VirtualNode } from "scripting"
import { BRAND_DARK, DANGER, SUCCESS, TEXT_MUTED, TEXT_PRIMARY } from "../core/theme"

const EDITOR_BAR = { light: "#F1F4FA", dark: "#1A2231" } as const

export type EditorNotice = { text: string; tone: "info" | "success" | "error" }

export function editorFileBar(options: {
  fileName: string
  isPreview: boolean
  onTogglePreview: () => void
  onPaste: () => void
  onCopy: () => void
}): VirtualNode {
  const { fileName, isPreview, onTogglePreview, onPaste, onCopy } = options
  return (
    <HStack spacing={8} padding={{ leading: 16, trailing: 10 }} background={EDITOR_BAR}>
      <Image systemName="chevron.left.forwardslash.chevron.right" font={16} foregroundStyle={BRAND_DARK} />
      <Text font={13} fontWeight="semibold" lineLimit={1} truncationMode="middle" foregroundStyle={TEXT_PRIMARY}>
        {fileName}
      </Text>
      <Spacer minLength={0} />
      <Button action={onTogglePreview} buttonStyle="plain" accessibilityLabel={isPreview ? "返回编辑" : "只读预览"}>
        <HStack spacing={5} frame={{ minHeight: 44 }} contentShape="rect" fixedSize={{ horizontal: true, vertical: false }}>
          <Image systemName={isPreview ? "pencil" : "eye"} font={13} foregroundStyle={BRAND_DARK} />
          <Text font={12} fontWeight="medium" foregroundStyle={TEXT_PRIMARY}>{isPreview ? "编辑" : "预览"}</Text>
        </HStack>
      </Button>
      <Menu accessibilityLabel="更多编辑操作" label={(
        <Image systemName="ellipsis" font={17} foregroundStyle={TEXT_PRIMARY} frame={{ width: 44, height: 44 }} />
      )}>
        <Button title="从剪贴板替换源码" systemImage="doc.on.clipboard" action={onPaste} />
        <Button title="复制当前源码" systemImage="doc.on.doc" action={onCopy} />
      </Menu>
    </HStack>
  )
}

export function editorStatusBar(options: {
  status: string
  hasChanges: boolean
  lineCount: number
  charCount: number
  notice: EditorNotice | null
}): VirtualNode {
  const { status, hasChanges, lineCount, charCount, notice } = options
  const statusColor = hasChanges ? BRAND_DARK : TEXT_MUTED
  const noticeColor = notice?.tone === "error" ? DANGER : notice?.tone === "success" ? SUCCESS : TEXT_MUTED
  return (
    <VStack alignment="leading" spacing={5} padding={{ leading: 16, trailing: 16, top: 8, bottom: 8 }} background={EDITOR_BAR}>
      {notice ? <Text font={12} lineLimit={2} fixedSize={{ horizontal: false, vertical: true }} foregroundStyle={noticeColor}>{notice.text}</Text> : null}
      <HStack spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Image systemName={hasChanges ? "circle.fill" : "circle"} font={7} foregroundStyle={statusColor} accessibilityHidden />
        <Text font={12} foregroundStyle={statusColor} lineLimit={1}>{status}</Text>
        <Spacer minLength={0} />
        <Text font={11} foregroundStyle={TEXT_MUTED} monospacedDigit lineLimit={1}>
          {`${lineCount.toLocaleString("zh-CN")} 行 · ${charCount.toLocaleString("zh-CN")} 字符`}
        </Text>
      </HStack>
    </VStack>
  )
}
