import {
  Button, EnvironmentValuesReader, HStack, Image, Spacer, Text, VStack, useMemo,
  type StyledText, type VirtualNode,
} from "scripting"
import {
  SOURCE_CODE_COLORS,
  getCodeLineCount, splitCodeLines, visitCodeTokens, type CodeColorScheme,
} from "../core/codeRender"
import { BRAND_DARK, TEXT_MUTED, TEXT_PRIMARY } from "../core/theme"

const PREVIEW_LINE_LIMIT = 6
const PREVIEW_CHAR_LIMIT = 1536
const SOURCE_CARD_SURFACE = { light: "#F5F7FC", dark: "#161C29" } as const
const SOURCE_HEADER_SURFACE = { light: "#FFFFFF", dark: "#222A38" } as const
const SOURCE_GUTTER = { light: "#687383", dark: "#99A5B7" } as const
const SOURCE_FONT = { name: "Menlo-Regular", size: 12 } as const

type SourceProps = { code: string; fileName?: string }
type PreviewLine = (string | StyledText)[]

function getPreviewLines(code: string, colorScheme: CodeColorScheme): PreviewLine[] {
  const lines = splitCodeLines(code.slice(0, PREVIEW_CHAR_LIMIT), PREVIEW_LINE_LIMIT)
  const rows: PreviewLine[] = lines.map(() => [])
  const colors = SOURCE_CODE_COLORS[colorScheme]
  let rowIndex = 0

  visitCodeTokens(lines.join("\n"), (text, kind) => {
    const parts = text.split("\n")
    parts.forEach((part, index) => {
      if (index > 0) rowIndex += 1
      if (!part) return

      rows[rowIndex]!.push(kind
        ? { content: part, font: SOURCE_FONT, foregroundColor: colors[kind] }
        : part)
    })
  })

  return rows
}

function sourcePreviewHeader({ fileName, caption, onOpen }: {
  fileName: string
  caption: string
  onOpen?: () => void
}): VirtualNode {
  const header = (
    <HStack
      spacing={10}
      padding={{ leading: 14, trailing: 14, top: 11, bottom: 11 }}
      frame={{ maxWidth: "infinity", minHeight: 48, alignment: "leading" }}
      contentShape="rect"
      background={SOURCE_HEADER_SURFACE}
    >
      <Image systemName="chevron.left.forwardslash.chevron.right" font={17} foregroundStyle={BRAND_DARK} />
      <VStack alignment="leading" spacing={2}>
        <Text font={14} fontWeight="semibold" foregroundStyle={TEXT_PRIMARY} lineLimit={1} truncationMode="middle">
          {fileName}
        </Text>
        <Text font={11} foregroundStyle={TEXT_MUTED} lineLimit={1}>{caption}</Text>
      </VStack>
      <Spacer minLength={4} />
      {onOpen ? (
        <HStack spacing={5} fixedSize={{ horizontal: true, vertical: false }}>
          <Text font={12} fontWeight="semibold" foregroundStyle={TEXT_PRIMARY}>查看全文</Text>
          <Image systemName="chevron.right" font={9} fontWeight="semibold" foregroundStyle={TEXT_MUTED} />
        </HStack>
      ) : null}
    </HStack>
  )

  return onOpen ? (
    <Button action={onOpen} buttonStyle="plain" accessibilityLabel={`${fileName}，${caption}，查看全文`}>
      {header}
    </Button>
  ) : header
}

function sourcePreviewLine(content: PreviewLine, index: number): VirtualNode {
  return (
    <HStack key={index} spacing={10}>
      <Text
        font={10}
        fontDesign="monospaced"
        foregroundStyle={SOURCE_GUTTER}
        frame={{ width: 14, alignment: "trailing" }}
        accessibilityHidden
      >
        {String(index + 1)}
      </Text>
      <Text
        styledText={{ font: SOURCE_FONT, content: content.length ? content : " " }}
        foregroundStyle={TEXT_PRIMARY}
        lineLimit={1}
        truncationMode="tail"
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      />
    </HStack>
  )
}

type PreviewProps = SourceProps & { onOpen: () => void }

export function WorkerSourcePreview(props: PreviewProps): VirtualNode {
  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {({ colorScheme }) => <WorkerSourceCard {...props} colorScheme={colorScheme} />}
    </EnvironmentValuesReader>
  )
}

function WorkerSourceCard({ code, fileName, onOpen, colorScheme }: PreviewProps & {
  colorScheme: CodeColorScheme
}): VirtualNode {
  const lineCount = useMemo(() => getCodeLineCount(code), [code])
  const lines = useMemo(() => getPreviewLines(code, colorScheme), [code, colorScheme])
  const total = `${lineCount.toLocaleString("zh-CN")} 行`
  const caption = lineCount > lines.length
    ? `${total} · 前 ${lines.length} 行`
    : lineCount ? total : "暂无源码"

  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={SOURCE_CARD_SURFACE}
      clipShape={{ type: "rect", cornerRadius: 16 }}
    >
      {sourcePreviewHeader({ fileName: fileName ?? "Worker 源码", caption, ...(lineCount ? { onOpen } : {}) })}
      {lines.length ? (
        <VStack
          alignment="leading"
          spacing={4}
          padding={{ leading: 10, trailing: 13, top: 11, bottom: 11 }}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {lines.map(sourcePreviewLine)}
        </VStack>
      ) : null}
    </VStack>
  )
}
