import { Button, HStack, Image, ScrollView } from "scripting"

type ComposeToolbarProps = {
  onInsert: (snippet: string, block: boolean) => void
}

type SnippetButton = {
  id: string
  systemImage: string
  accessibilityLabel: string
  snippet: string
  block: boolean
}

const SNIPPET_BUTTONS: readonly SnippetButton[] = [
  { id: "bold", systemImage: "bold", accessibilityLabel: "粗体", snippet: "**粗体**", block: false },
  { id: "italic", systemImage: "italic", accessibilityLabel: "斜体", snippet: "*斜体*", block: false },
  { id: "strike", systemImage: "strikethrough", accessibilityLabel: "删除线", snippet: "~~删除线~~", block: false },
  { id: "heading", systemImage: "number", accessibilityLabel: "标题", snippet: "## 标题\n", block: true },
  { id: "bullet", systemImage: "list.bullet", accessibilityLabel: "无序列表", snippet: "- 列表项\n- 列表项\n", block: true },
  { id: "ordered", systemImage: "list.number", accessibilityLabel: "有序列表", snippet: "1. 第一项\n2. 第二项\n", block: true },
  { id: "quote", systemImage: "text.quote", accessibilityLabel: "引用", snippet: "> 引用内容\n", block: true },
  { id: "link", systemImage: "link", accessibilityLabel: "链接", snippet: "[链接文字](https://)", block: false },
  { id: "code", systemImage: "chevron.left.forwardslash.chevron.right", accessibilityLabel: "代码块", snippet: "```\n代码\n```\n", block: true },
  { id: "divider", systemImage: "minus", accessibilityLabel: "分隔线", snippet: "---\n", block: true },
]

export function ComposeToolbar({ onInsert }: ComposeToolbarProps) {
  return (
    <ScrollView axes="horizontal" scrollIndicator="hidden">
      <HStack
        spacing={4}
        padding={{ horizontal: 12, vertical: 4 }}
        buttonStyle="borderless"
      >
        {SNIPPET_BUTTONS.map(item => (
          <Button
            key={item.id}
            accessibilityLabel={item.accessibilityLabel}
            action={() => onInsert(item.snippet, item.block)}
          >
            <HStack
              alignment="center"
              frame={{ width: 36, height: 32 }}
            >
              <Image
                systemName={item.systemImage}
                font={15}
                foregroundStyle="label"
              />
            </HStack>
          </Button>
        ))}
      </HStack>
    </ScrollView>
  )
}
