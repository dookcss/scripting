import {
  Button,
  HStack,
  Image,
  Markdown,
  Navigation,
  NavigationStack,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"

type AiResultViewProps = {
  title: string
  systemImage: string
  heading: string
  content: string
  truncated: boolean
}

export function AiResultView({
  title,
  systemImage,
  heading,
  content,
  truncated,
}: AiResultViewProps) {
  const dismiss = Navigation.useDismiss()

  const handleCopy = async () => {
    await Pasteboard.setString(content)
    void Haptics.transient(0.6, 0.4).catch(() => {})
    Dialog.alert({ title: "已复制", message: "结果已复制到剪贴板。" })
  }

  return (
    <NavigationStack>
      <ZStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle={title}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="完成" action={dismiss} />,
          topBarTrailing: (
            <Button accessibilityLabel="复制" action={handleCopy}>
              <Image systemName="doc.on.doc" font={15} foregroundStyle="systemBlue" />
            </Button>
          ),
        }}
      >
        <VStack
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background="systemGroupedBackground"
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />

        <ScrollView frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <VStack
            alignment="leading"
            spacing={12}
            padding={{ horizontal: 16, top: 12, bottom: 28 }}
            frame={{ maxWidth: "infinity", alignment: "topLeading" }}
          >
            <VStack
              alignment="leading"
              spacing={14}
              padding={16}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{
                style: "secondarySystemGroupedBackground",
                shape: { type: "rect", cornerRadius: 18, style: "continuous" },
              }}
              shadow={{ color: "rgba(0,0,0,0.03)", radius: 10, x: 0, y: 2 }}
            >
              <HStack spacing={10} alignment="center">
                <HStack
                  alignment="center"
                  frame={{ width: 34, height: 34 }}
                  background={{
                    style: "rgba(0,122,255,0.12)",
                    shape: { type: "rect", cornerRadius: 10, style: "continuous" },
                  }}
                >
                  <Image systemName={systemImage} font={16} foregroundStyle="systemBlue" />
                </HStack>
                <VStack alignment="leading" spacing={1}>
                  <Text font={16} fontWeight="bold" foregroundStyle="label">
                    {heading}
                  </Text>
                  <Text font={11} foregroundStyle="tertiaryLabel">
                    由 AI 模型基于邮件内容提炼
                  </Text>
                </VStack>
                <Spacer />
              </HStack>

              {truncated ? (
                <HStack spacing={6} alignment="center">
                  <Image
                    systemName="exclamationmark.circle"
                    font={13}
                    foregroundStyle="systemOrange"
                  />
                  <Text font={12} foregroundStyle="systemOrange">
                    正文较长，本次总结基于限制范围内的前段内容生成。
                  </Text>
                </HStack>
              ) : null}

              <Markdown content={content} />
            </VStack>
          </VStack>
        </ScrollView>
      </ZStack>
    </NavigationStack>
  )
}
