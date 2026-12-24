import {
  Button, HStack, Spacer, Text, VStack, WebView, ZStack,
  useColorScheme, useEffect, useMemo, useState,
  type VirtualNode,
} from "scripting"
import {
  buildSourceHtml, getSourcePages, SOURCE_PAGE_BACKGROUND, type SourcePage,
} from "../core/codeRender"
import { BRAND_DARK, TEXT_MUTED } from "../core/theme"

const READER_BAR = { light: "#F1F4FA", dark: "#1A2231" } as const
const SOURCE_LOAD_TIMEOUT_MS = 6000

function WorkerSourceDocument({ code, page, shouldHighlight }: {
  code: string
  page: SourcePage
  shouldHighlight: boolean
}): VirtualNode {
  const colorScheme = useColorScheme()
  const controller = useMemo(() => new WebViewController({ ephemeral: true }), [])
  const [hasLoadError, setHasLoadError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => () => controller.dispose(), [controller])

  useEffect(() => {
    let isActive = true
    setHasLoadError(false)
    const timeout = setTimeout(() => {
      if (isActive) setHasLoadError(true)
    }, SOURCE_LOAD_TIMEOUT_MS)

    async function loadSource() {
      try {
        const html = buildSourceHtml(code, { colorScheme, page, shouldHighlight })
        const isLoaded = await controller.loadHTML(html)
        if (isActive) setHasLoadError(!isLoaded)
      } catch {
        if (isActive) setHasLoadError(true)
      } finally {
        clearTimeout(timeout)
      }
    }

    void loadSource()
    return () => {
      isActive = false
      clearTimeout(timeout)
    }
  }, [controller, code, colorScheme, page, shouldHighlight, retryCount])

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <WebView controller={controller} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
      {hasLoadError ? (
        <VStack
          spacing={12}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background={SOURCE_PAGE_BACKGROUND}
        >
          <Text foregroundStyle={TEXT_MUTED}>未能显示源码</Text>
          <Button title="重试" action={() => setRetryCount(count => count + 1)} />
        </VStack>
      ) : null}
    </ZStack>
  )
}

function sourcePageButton(title: string, isAvailable: boolean, action: () => void): VirtualNode {
  const label = (
    <Text font={13} fontWeight="semibold" foregroundStyle={isAvailable ? BRAND_DARK : TEXT_MUTED}>
      {title}
    </Text>
  )

  return (
    <HStack frame={{ minWidth: 64, minHeight: 44 }}>
      {isAvailable ? (
        <Button action={action} buttonStyle="plain">
          <HStack frame={{ minWidth: 64, minHeight: 44 }} contentShape="rect">{label}</HStack>
        </Button>
      ) : label}
    </HStack>
  )
}

function sourcePageControls(pageIndex: number, pageCount: number, onPageChange: (index: number) => void): VirtualNode {
  return (
    <HStack spacing={8} padding={{ leading: 10, trailing: 10 }} background={READER_BAR}>
      {sourcePageButton("上一页", pageIndex > 0, () => onPageChange(pageIndex - 1))}
      <Spacer />
      <Text font={12} monospacedDigit foregroundStyle={TEXT_MUTED}>{`第 ${pageIndex + 1} / ${pageCount} 页`}</Text>
      <Spacer />
      {sourcePageButton("下一页", pageIndex + 1 < pageCount, () => onPageChange(pageIndex + 1))}
    </HStack>
  )
}

export function WorkerSourceView({ code, fileName }: { code: string; fileName?: string }): VirtualNode {
  const pages = useMemo(() => getSourcePages(code), [code])
  const [requestedPage, setRequestedPage] = useState(0)
  const pageIndex = Math.min(requestedPage, pages.length - 1)
  const page = pages[pageIndex]
  const lastPage = pages[pages.length - 1]
  const lineCount = lastPage ? lastPage.firstLine + lastPage.lineCount - 1 : 0

  return (
    <VStack
      spacing={0}
      navigationTitle={fileName ?? "Worker 源码"}
      navigationBarTitleDisplayMode="inline"
      background={SOURCE_PAGE_BACKGROUND}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <Text
        font={12}
        monospacedDigit
        foregroundStyle={TEXT_MUTED}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        padding={{ leading: 16, trailing: 16, top: 10, bottom: 10 }}
        background={READER_BAR}
      >
        {`${fileName ? "入口源码" : "脚本源码"} · ${lineCount.toLocaleString("zh-CN")} 行 · 只读`}
      </Text>
      {pages.length > 1 ? sourcePageControls(pageIndex, pages.length, setRequestedPage) : null}
      {page ? (
        <WorkerSourceDocument code={code} page={page} shouldHighlight={pages.length === 1} />
      ) : (
        <Text foregroundStyle={TEXT_MUTED} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>暂无源码</Text>
      )}
    </VStack>
  )
}
