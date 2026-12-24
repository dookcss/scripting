import {
  Button,
  HStack,
  Image,
  Menu,
  Navigation,
  ProgressView,
  Spacer,
  Text,
  VStack,
  WebView,
  type VirtualNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import { GRAY, GREEN, RED } from "../utils/constants"
import { errMsg } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

const DEFAULT_INTERVAL = 2000
const FONT_SIZE_KEY = "ql.log.fontSize"
const WRAP_KEY = "ql.log.wrap"
const FONT_SIZES = [11, 12, 14, 16, 18] as const
type FontSize = (typeof FONT_SIZES)[number]
const FONT_LABELS: Record<FontSize, string> = {
  11: "更小",
  12: "标准",
  14: "较大",
  16: "大",
  18: "更大",
}

function loadFontSize(): FontSize {
  const saved = Storage.get<number>(FONT_SIZE_KEY)
  return (FONT_SIZES as readonly number[]).includes(saved as number)
    ? (saved as FontSize)
    : 12
}

function saveFontSize(size: FontSize) {
  Storage.set(FONT_SIZE_KEY, size)
}

function loadWrap(): boolean {
  const saved = Storage.get<boolean>(WRAP_KEY)
  return saved == null ? true : !!saved
}

function saveWrap(wrap: boolean) {
  Storage.set(WRAP_KEY, wrap)
}

function timeLabel(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function buildLogHTML(
  text: string,
  options: { live: boolean; autoScroll: boolean; fontSize: number; wrap: boolean },
): string {
  const fontSize = options.fontSize
  const wrap = options.wrap
  const safeText = JSON.stringify(text || "暂无日志")
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")

  return String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<style>
  :root {
    color-scheme: light dark;
    --bg: #ffffff;
    --text: #1c1c1e;
    --red: #ff3b30;
    --gray: #8e8e93;
    --green: #34c759;
    --fab-bg: rgba(255, 255, 255, 0.85);
    --fab-border: rgba(0, 0, 0, 0.08);
    --fab-shadow: 0 4px 18px rgba(0, 0, 0, 0.12);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1c1c1e;
      --text: #f2f2f7;
      --red: #ff453a;
      --gray: #8e8e93;
      --green: #30d158;
      --fab-bg: rgba(44, 44, 46, 0.85);
      --fab-border: rgba(255, 255, 255, 0.12);
      --fab-shadow: 0 4px 20px rgba(0, 0, 0, 0.4);
    }
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: var(--bg); color: var(--text); overflow: hidden;
  }
  #log-container {
    width: 100%; height: 100%; overflow-y: auto; overflow-x: auto;
    padding: 14px 16px 100px 16px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: ${fontSize}px;
    line-height: 1.6;
    -webkit-user-select: text; user-select: text;
    -webkit-tap-highlight-color: transparent;
  }
  #log-container.wrap {
    white-space: pre-wrap; word-break: break-all;
  }
  #log-container.nowrap {
    white-space: pre; word-break: normal;
  }
  .log-line.error { color: var(--red); font-weight: 600; }
  .log-line.comment { color: var(--gray); }

  #fab-wrapper {
    position: fixed; z-index: 999;
    bottom: calc(48px + env(safe-area-inset-bottom, 0px));
    right: calc(16px + env(safe-area-inset-right, 0px));
    width: 60px; height: 60px;
    user-select: none; -webkit-user-select: none;
  }

  #fab-btn {
    width: 60px; height: 60px; border-radius: 30px;
    background: var(--fab-bg); border: 1px solid var(--fab-border);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    box-shadow: var(--fab-shadow);
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; flex-shrink: 0;
    transition: transform 0.2s ease, background-color 0.2s ease;
  }
  #fab-btn:active { transform: scale(0.92); }
  #fab-btn svg { width: 26px; height: 26px; fill: var(--text); transition: transform 0.3s ease; }
  #fab-btn.open svg { transform: rotate(90deg); }

  #capsule-panel {
    position: absolute; top: 50%; right: 68px;
    height: 52px; border-radius: 26px; padding: 0 16px;
    background: var(--fab-bg); border: 1px solid var(--fab-border);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    box-shadow: var(--fab-shadow);
    display: flex; align-items: center; gap: 16px;
    white-space: nowrap;
    opacity: 0; pointer-events: none;
    transform: translateY(-50%) scale(0.85);
    transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
    transform-origin: right center;
  }
  #fab-wrapper.layout-left #capsule-panel {
    right: auto; left: 68px;
    transform-origin: left center;
  }
  #capsule-panel.expanded {
    opacity: 1; pointer-events: auto; transform: translateY(-50%) scale(1);
  }

  .panel-action-btn {
    background: transparent; border: none; padding: 0;
    width: 28px; height: 28px; border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; color: var(--text);
    transition: background-color 0.15s ease, transform 0.15s ease;
  }
  .panel-action-btn:active { transform: scale(0.88); }
  .panel-action-btn svg { width: 18px; height: 18px; fill: currentColor; }
  .panel-action-btn.active { color: var(--green); }
</style>
</head>
<body>
<div id="log-container" class="${wrap ? "wrap" : "nowrap"}"></div>

<div id="fab-wrapper" class="layout-right">
  <div id="capsule-panel">
    <button class="panel-action-btn" id="btn-copy-all" title="复制全文">
      <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
    </button>
    <button class="panel-action-btn ${options.autoScroll ? "active" : ""}" id="btn-auto-scroll" title="自动置底">
      <svg viewBox="0 0 24 24"><path d="M20 12l-1.41-1.41L13 16.17V4h-2v12.17l-5.58-5.59L4 12l8 8 8-8z"/></svg>
    </button>
    <button class="panel-action-btn ${wrap ? "active" : ""}" id="btn-wrap" title="自动换行">
      <svg viewBox="0 0 24 24"><path d="M4 19h6v-2H4v2zM20 5H4v2h16V5zm-3 6H4v2h13.25c1.1 0 2 .9 2 2s-.9 2-2 2H15v-2l-3 3 3 3v-2h2c2.21 0 4-1.79 4-4s-1.79-4-4-4z"/></svg>
    </button>
    <button class="panel-action-btn ${options.live ? "active" : ""}" id="btn-live" title="实时更新">
      <svg viewBox="0 0 24 24"><path d="M7 2v11h3v9l7-12h-4l4-8z"/></svg>
    </button>
    <button class="panel-action-btn" id="btn-refresh" title="手动刷新">
      <svg viewBox="0 0 24 24"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>
    </button>
  </div>

  <div id="fab-btn">
    <svg viewBox="0 0 24 24"><path d="M19.43 12.98c.04-.32.07-.64.07-.98s-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.23.09.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zM12 15.5c-1.93 0-3.5-1.57-3.5-3.5s1.57-3.5 3.5-3.5 3.5 1.57 3.5 3.5-1.57 3.5-3.5 3.5z"/></svg>
  </div>
</div>

<script>
(() => {
  const rawText = ${safeText};
  const container = document.getElementById('log-container');
  const fabWrapper = document.getElementById('fab-wrapper');
  const fabBtn = document.getElementById('fab-btn');
  const capsulePanel = document.getElementById('capsule-panel');

  const btnCopyAll = document.getElementById('btn-copy-all');
  const btnAutoScroll = document.getElementById('btn-auto-scroll');
  const btnWrap = document.getElementById('btn-wrap');
  const btnLive = document.getElementById('btn-live');
  const btnRefresh = document.getElementById('btn-refresh');

  let isExpanded = false;
  let renderedText = '';

  function escapeHTML(str) {
    return str.replace(/[&<>]/g, ch => ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : '&gt;');
  }

  function isErrorLine(line) {
    if (!/\b(error|fail|failed|exception|traceback)\b/i.test(line)) return false;
    if (/\b0\s+(error|errors|fail|failed|failures?)\b/i.test(line)) return false;
    if (/\berror\s*[:=]\s*(none|null|false|0|无)\b/i.test(line)) return false;
    return true;
  }

  function linesToHTML(lines) {
    let html = '';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let cls = 'log-line';
      if (isErrorLine(line)) cls += ' error';
      else if (line.startsWith('#')) cls += ' comment';
      html += '<div class="' + cls + '">' + (escapeHTML(line) || ' ') + '</div>';
    }
    return html;
  }

  function render(text) {
    const normalized = text || '';
    if (renderedText && normalized.startsWith(renderedText) && normalized.length > renderedText.length) {
      const prevTail = renderedText.endsWith('\n');
      const delta = normalized.slice(renderedText.length);
      if (prevTail) {
        container.insertAdjacentHTML('beforeend', linesToHTML(delta.split(/\r?\n/)));
        renderedText = normalized;
        return;
      }
    }
    container.innerHTML = linesToHTML(normalized.split(/\r?\n/));
    renderedText = normalized;
  }

  render(rawText);

  function togglePanel(open) {
    isExpanded = open !== undefined ? open : !isExpanded;
    if (isExpanded) {
      capsulePanel.classList.add('expanded');
      fabBtn.classList.add('open');
    } else {
      capsulePanel.classList.remove('expanded');
      fabBtn.classList.remove('open');
    }
  }

  fabBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePanel();
  });

  document.addEventListener('click', (e) => {
    if (isExpanded && !fabWrapper.contains(e.target)) {
      togglePanel(false);
    }
  });

  function updateLayoutDirection() {
    if (window.innerWidth < 100) return;
    const rect = fabBtn.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const isLeftSide = (rect.left + rect.width / 2) < (windowWidth / 2);

    if (isLeftSide) {
      fabWrapper.classList.remove('layout-right');
      fabWrapper.classList.add('layout-left');
    } else {
      fabWrapper.classList.remove('layout-left');
      fabWrapper.classList.add('layout-right');
    }
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  let isDragging = false;
  let startX = 0, startY = 0;
  let initialLeft = 0, initialTop = 0;

  function finishDrag() {
    if (!isDragging) return;
    isDragging = false;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;
    const rect = fabWrapper.getBoundingClientRect();
    const isLeft = (rect.left + rect.width / 2) < (windowWidth / 2);

    const targetLeft = isLeft ? 16 : Math.max(16, windowWidth - rect.width - 16);
    const targetTop = clamp(rect.top, 16, Math.max(16, windowHeight - rect.height - 24));
    fabWrapper.style.left = targetLeft + 'px';
    fabWrapper.style.top = targetTop + 'px';
    updateLayoutDirection();
  }

  fabBtn.addEventListener('touchstart', (e) => {
    const touch = e.touches[0];
    isDragging = false;
    startX = touch.clientX;
    startY = touch.clientY;
    const rect = fabWrapper.getBoundingClientRect();
    initialLeft = rect.left;
    initialTop = rect.top;
  }, { passive: true });

  fabBtn.addEventListener('touchmove', (e) => {
    const touch = e.touches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      e.preventDefault();
      isDragging = true;
      if (isExpanded) togglePanel(false);
      const rect = fabWrapper.getBoundingClientRect();
      const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
      const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
      fabWrapper.style.left = clamp(initialLeft + dx, 8, maxLeft) + 'px';
      fabWrapper.style.top = clamp(initialTop + dy, 8, maxTop) + 'px';
      fabWrapper.style.right = 'auto';
      fabWrapper.style.bottom = 'auto';
    }
  }, { passive: false });

  fabBtn.addEventListener('touchend', finishDrag);
  fabBtn.addEventListener('touchcancel', finishDrag);

  updateLayoutDirection();
  requestAnimationFrame(updateLayoutDirection);
  window.addEventListener('load', updateLayoutDirection);
  window.addEventListener('resize', () => {
    if (fabWrapper.style.left) {
      const rect = fabWrapper.getBoundingClientRect();
      const maxTop = Math.max(16, window.innerHeight - rect.height - 24);
      const isLeft = (rect.left + rect.width / 2) < (window.innerWidth / 2);
      fabWrapper.style.left = (isLeft ? 16 : Math.max(16, window.innerWidth - rect.width - 16)) + 'px';
      fabWrapper.style.top = clamp(rect.top, 16, maxTop) + 'px';
    }
    updateLayoutDirection();
  });

  btnCopyAll.addEventListener('click', () => {
    togglePanel(false);
    try { window.webkit.messageHandlers.action.postMessage({ type: 'copyAll' }); } catch (_) {}
  });

  btnAutoScroll.addEventListener('click', () => {
    togglePanel(false);
    try { window.webkit.messageHandlers.action.postMessage({ type: 'toggleAutoScroll' }); } catch (_) {}
  });

  btnWrap.addEventListener('click', () => {
    togglePanel(false);
    try { window.webkit.messageHandlers.action.postMessage({ type: 'toggleWrap' }); } catch (_) {}
  });

  btnLive.addEventListener('click', () => {
    togglePanel(false);
    try { window.webkit.messageHandlers.action.postMessage({ type: 'toggleLive' }); } catch (_) {}
  });

  btnRefresh.addEventListener('click', () => {
    togglePanel(false);
    try { window.webkit.messageHandlers.action.postMessage({ type: 'refresh' }); } catch (_) {}
  });

  function applyWrap(on) {
    container.classList.toggle('wrap', !!on);
    container.classList.toggle('nowrap', !on);
    btnWrap.classList.toggle('active', !!on);
  }

  window.logAPI = {
    updateContent: (newText, autoScroll) => {
      render(newText);
      if (autoScroll) {
        setTimeout(() => {
          container.scrollTop = container.scrollHeight;
        }, 30);
      }
    },
    updateState: (live, autoScroll, wrap) => {
      btnLive.classList.toggle('active', !!live);
      btnAutoScroll.classList.toggle('active', !!autoScroll);
      if (wrap !== undefined) applyWrap(wrap);
    },
    setFontSize: (size) => {
      container.style.fontSize = size + 'px';
    },
    setWrap: (on) => {
      applyWrap(on);
    },
    scrollToBottom: () => {
      container.scrollTop = container.scrollHeight;
    }
  };
})();
</script>
</body>
</html>`
}

export function LogPage(props: {
  title: string
  load: () => Promise<string>
  live?: boolean
  autoScroll?: boolean
  interval?: number
  dismissable?: boolean
}): VirtualNode {
  const dismiss = Navigation.useDismiss()
  const interval = props.interval ?? DEFAULT_INTERVAL
  const controller = useMemo(() => new WebViewController({ ephemeral: true }), [])
  const bridge = useMemo(() => ({ installed: false }), [])
  
  const [content, setContent] = useState("")
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  const [live, setLive] = useState(props.live ?? true)
  const [autoScroll, setAutoScroll] = useState(props.autoScroll ?? true)
  const [updatedAt, setUpdatedAt] = useState("")
  const [fontSize, setFontSize] = useState<FontSize>(loadFontSize)
  const [wrap, setWrap] = useState(loadWrap)

  const mountedRef = useRef(true)
  const busyRef = useRef(false)
  const startedRef = useRef(false)
  const timerRef = useRef<number>()
  const liveRef = useRef(live)
  liveRef.current = live
  const autoScrollRef = useRef(autoScroll)
  autoScrollRef.current = autoScroll
  const contentRef = useRef(content)
  contentRef.current = content
  const rawContentRef = useRef("")
  const readyRef = useRef(ready)
  readyRef.current = ready
  const fontSizeRef = useRef(fontSize)
  fontSizeRef.current = fontSize
  const wrapRef = useRef(wrap)
  wrapRef.current = wrap

  useEffect(() => {
    return () => controller.dispose()
  }, [controller])

  async function copyAll() {
    const text = rawContentRef.current
    if (!text) {
      await Dialog.alert({ title: "暂无内容", message: "当前没有可复制的日志内容。" })
      return
    }
    await Pasteboard.setString(text)
    await Dialog.alert({ title: "已复制", message: "全部日志已复制到剪贴板。" })
  }

  function syncWebState() {
    if (!readyRef.current) return
    void controller.evaluateJavaScript(
      `window.logAPI && window.logAPI.updateState(${liveRef.current}, ${autoScrollRef.current}, ${wrapRef.current})`,
    )
  }

  function handleToggleAutoScroll() {
    const next = !autoScrollRef.current
    setAutoScroll(next)
    autoScrollRef.current = next
    syncWebState()
    if (next && readyRef.current) {
      void controller.evaluateJavaScript("window.logAPI && window.logAPI.scrollToBottom()")
    }
  }

  function handleToggleLive() {
    const next = !liveRef.current
    setLive(next)
    liveRef.current = next
    syncWebState()
  }

  function handleToggleWrap() {
    const next = !wrapRef.current
    setWrap(next)
    wrapRef.current = next
    saveWrap(next)
    if (readyRef.current) {
      void controller.evaluateJavaScript(`window.logAPI && window.logAPI.setWrap(${next})`)
    }
  }

  function applyFontSize(size: FontSize) {
    tapFeedback()
    setFontSize(size)
    fontSizeRef.current = size
    saveFontSize(size)
    if (readyRef.current) {
      void controller.evaluateJavaScript(
        `window.logAPI && window.logAPI.setFontSize(${size})`,
      )
    }
  }

  async function fetchOnce(silent: boolean) {
    if (busyRef.current) return
    busyRef.current = true
    if (!silent) {
      setLoading(true)
      setError("")
    }
    try {
      if (!bridge.installed) {
        await controller.addScriptMessageHandler("action", (msg: unknown) => {
          const payload = msg as { type?: string } | null
          tapFeedback()
          if (payload?.type === "copyAll") {
            void copyAll()
          } else if (payload?.type === "toggleAutoScroll") {
            handleToggleAutoScroll()
          } else if (payload?.type === "toggleWrap") {
            handleToggleWrap()
          } else if (payload?.type === "toggleLive") {
            handleToggleLive()
          } else if (payload?.type === "refresh") {
            void fetchOnce(false)
          }
          return true
        })
        bridge.installed = true
      }

      const text = await props.load()
      if (!mountedRef.current) return
      const hasContent = !!(text && text.trim().length > 0)
      rawContentRef.current = hasContent ? text : ""
      const next = hasContent ? text : "暂无日志"

      if (!readyRef.current) {
        contentRef.current = next
        setContent(next)
        const loaded = await controller.loadHTML(
          buildLogHTML(next, {
            live: liveRef.current,
            autoScroll: autoScrollRef.current,
            fontSize: fontSizeRef.current,
            wrap: wrapRef.current,
          }),
        )
        if (!mountedRef.current) return
        if (loaded) {
          readyRef.current = true
          setReady(true)
          if (autoScrollRef.current) {
            void controller.evaluateJavaScript("window.logAPI && window.logAPI.scrollToBottom()")
          }
        }
      } else {
        if (contentRef.current !== next) {
          contentRef.current = next
          setContent(next)
          const safe = JSON.stringify(next)
            .replace(/</g, "\\u003c")
            .replace(/\u2028/g, "\\u2028")
            .replace(/\u2029/g, "\\u2029")
          void controller.evaluateJavaScript(
            `window.logAPI && window.logAPI.updateContent(${safe}, ${autoScrollRef.current})`,
          )
        }
      }
      setUpdatedAt(timeLabel())
      setError("")
    } catch (e) {
      if (!mountedRef.current) return
      setError(errMsg(e))
    } finally {
      busyRef.current = false
      if (mountedRef.current && !silent) setLoading(false)
    }
  }

  function stopTimer() {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
      timerRef.current = undefined
    }
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopTimer()
    }
  }, [])

  useEffect(() => {
    stopTimer()
    if (!live || (error && !ready)) return

    let cancelled = false

    async function tick() {
      const startedAt = Date.now()
      await fetchOnce(true)
      if (cancelled || !mountedRef.current || !liveRef.current) return
      const elapsed = Date.now() - startedAt
      const delay = Math.max(0, interval - elapsed)
      timerRef.current = setTimeout(() => {
        void tick()
      }, delay)
    }

    timerRef.current = setTimeout(() => {
      void tick()
    }, interval)

    return () => {
      cancelled = true
      stopTimer()
    }
  }, [live, interval, error, ready])

  function onAppear() {
    if (startedRef.current) return
    startedRef.current = true
    void fetchOnce(false)
  }

  return (
    <VStack
      spacing={0}
      navigationTitle={props.title}
      navigationBarTitleDisplayMode="inline"
      onAppear={onAppear}
      toolbar={{
        topBarLeading: props.dismissable ? (
          <Button action={() => { tapFeedback(); dismiss() }} buttonStyle="borderless">
            <Image systemName="chevron.backward" font={18} fontWeight="semibold" foregroundStyle={GREEN} />
          </Button>
        ) : undefined,
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Menu
              label={
                <Image systemName="textformat.size" font={17} foregroundStyle={GREEN} />
              }
            >
              {FONT_SIZES.map(size => (
                <Button
                  key={size}
                  title={`${FONT_LABELS[size]}  ${size}px${fontSize === size ? "  ✓" : ""}`}
                  action={() => applyFontSize(size)}
                />
              ))}
            </Menu>
          </HStack>
        ),
      }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <HStack
        padding={{ horizontal: 16, vertical: 8 }}
        background={{ light: "#00000005", dark: "#FFFFFF0A" }}
      >
        <Spacer />
        <Text font={12} foregroundStyle={live ? GREEN : GRAY}>
          {live ? "实时更新中" : "已暂停"}
          {autoScroll ? " · 跟随" : ""}
          {updatedAt ? ` · ${updatedAt}` : ""}
        </Text>
      </HStack>

      {loading && !ready ? (
        <VStack spacing={10} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <ProgressView title="读取日志..." />
        </VStack>
      ) : null}

      {error && !ready ? (
        <VStack spacing={12} padding={24} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Text foregroundStyle={RED}>{error}</Text>
          <Button title="重试" foregroundStyle={GREEN} action={() => { tapFeedback(); void fetchOnce(false) }} />
        </VStack>
      ) : null}

      <WebView
        controller={controller}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        layoutPriority={1}
      />
    </VStack>
  )
}
