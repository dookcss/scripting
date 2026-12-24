import { TOOL_RAIL_CONTENT_RESERVE } from "../ui/toolRailMetrics"

export type InlineAttachment = {
  filename: string
  content: string
  mimeType?: string
  contentId?: string
  isInline?: boolean
}

const BODY_BOTTOM_INSET = TOOL_RAIL_CONTENT_RESERVE

const READER_STYLE = `
  <style>
    :root { color-scheme: light dark; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 16px;
      line-height: 1.5;
      color: #333333;
      background: transparent;
      padding: 12px;
      padding-bottom: ${BODY_BOTTOM_INSET}px;
      margin: 0;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    a {
      color: #007AFF;
      text-decoration: underline;
    }
    img, video { max-width: 100% !important; height: auto !important; }
    table { max-width: 100% !important; }
    pre, code { white-space: pre-wrap; word-break: break-all; }
    blockquote {
      margin: 0 0 0 8px;
      padding-left: 10px;
      border-left: 3px solid #d0d0d5;
      color: #666666;
    }
    @media (prefers-color-scheme: dark) {
      body { color: #f2f2f7; }
      a { color: #0A84FF; }
      blockquote { border-left-color: #48484a; color: #aeaeb2; }
    }
  </style>
  <script>
    document.addEventListener('DOMContentLoaded', function() {
      var links = document.querySelectorAll('a');
      for (var i = 0; i < links.length; i++) {
        if (links[i].getAttribute('target') === '_blank') {
          links[i].removeAttribute('target');
        }
      }
    });
  </script>
`

export function resolveInlineImages(
  html: string,
  attachments: readonly InlineAttachment[] | undefined,
): string {
  if (!html || !attachments?.length) return html

  const sources = new Map<string, string>()
  for (const attachment of attachments) {
    if (!attachment.contentId || !attachment.content) continue
    const mimeType = attachment.mimeType || "application/octet-stream"
    sources.set(
      attachment.contentId,
      `data:${mimeType};base64,${attachment.content}`,
    )
  }
  if (sources.size === 0) return html

  return html.replace(/cid:([\w.@+-]+)/gi, (match, id: string) => {
    return sources.get(id) ?? match
  })
}

export function injectReaderStyles(html: string): string {
  if (!html) return html

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, match => `${match}${READER_STYLE}`)
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(
      /<html[^>]*>/i,
      match => `${match}<head>${READER_STYLE}</head>`,
    )
  }
  return `<html><head>${READER_STYLE}</head><body>${html}</body></html>`
}

export function buildReadableHtml(
  html: string,
  attachments: readonly InlineAttachment[] | undefined,
): string {
  return injectReaderStyles(resolveInlineImages(html, attachments))
}

export function selectVisibleAttachments<T extends InlineAttachment>(
  attachments: readonly T[] | undefined,
): T[] {
  if (!attachments?.length) return []
  return attachments.filter(item => !item.isInline)
}
