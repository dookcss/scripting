import { SOURCE_CODE_COLORS, SOURCE_PAGE_BACKGROUND } from "./codeRender"

export const EDITOR_EVENT = "workerEditorStats"

export function normalizeEditorSource(source: string): string {
  return source.replace(/\r\n?/g, "\n")
}

const EDITOR_SCRIPT = String.raw`
const field = document.querySelector('textarea');
const codeLayer = document.querySelector('.highlight-code');
const numbers = document.querySelector('.line-numbers');
const gutter = document.querySelector('.gutter');
const rowHeight = 21;
const maxHighlightedLength = 96 * 1024;
const largeHighlightThreshold = 12 * 1024;
const largeHighlightDebounceMs = 90;
const checkpointIdleMs = 2500;
const keywords = new Set('async await break case catch class const continue default delete do else export extends false finally for from function get if import in instanceof let new null of return set static super switch this throw true try typeof undefined var void while yield'.split(' '));
const tokenPattern = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|\x60(?:\\[\s\S]|[^\x60\\])*\x60?|\b\d[\w.]*(?:[eE][+-]\d+)?|[\w$]+/g;
let baseline = initialBaseline;
let lineCount = 1;
let renderFrame = 0;
let highlightTimer = 0;
let statsTimer = 0;
let checkpointTimer = 0;
let isComposing = false;

function postEditorMessage(includeSource) {
  const receiver = window.webkit?.messageHandlers?.${EDITOR_EVENT};
  const source = field.value;
  if (!receiver) return Promise.resolve(false);
  const payload = {
    lineCount: source ? lineCount : 0,
    charCount: source.length,
    hasChanges: source !== baseline,
  };
  if (includeSource) payload.source = source;
  return receiver.postMessage(payload).then(() => true, () => false);
}

function reportStats() {
  clearTimeout(statsTimer);
  return postEditorMessage(false);
}

function reportCheckpoint() {
  clearTimeout(checkpointTimer);
  return postEditorMessage(true);
}

function classifyToken(token, next) {
  if (token[0] === '/') return 'cmt';
  if ('\"\'\x60'.includes(token[0])) return 'str';
  if (/^\d/.test(token)) return 'num';
  if (keywords.has(token)) return 'kw';
  return next === '(' ? 'fn' : '';
}

function paintCode(source) {
  clearTimeout(highlightTimer);
  if (source.length > maxHighlightedLength || isComposing) {
    field.classList.remove('highlighted');
    codeLayer.replaceChildren();
    return;
  }
  const fragment = document.createDocumentFragment();
  let position = 0;
  for (const match of source.matchAll(tokenPattern)) {
    const token = match[0];
    const end = match.index + token.length;
    const next = source[end];
    const kind = classifyToken(token, next);
    if (!kind) continue;
    fragment.append(source.slice(position, match.index));
    const span = document.createElement('span');
    span.className = kind;
    span.textContent = token;
    fragment.append(span);
    position = end;
  }
  fragment.append(source.slice(position));
  codeLayer.replaceChildren(fragment);
  field.classList.add('highlighted');
}

function syncScroll() {
  const top = field.scrollTop;
  codeLayer.style.transform = 'translate(' + -field.scrollLeft + 'px,' + -top + 'px)';
  const first = Math.max(0, Math.floor(top / rowHeight));
  const count = Math.min(lineCount - first, Math.ceil(field.clientHeight / rowHeight) + 2);
  const visible = Array.from({ length: Math.max(0, count) }, (_, index) => String(first + index + 1));
  numbers.textContent = visible.join('\n');
  numbers.style.transform = 'translateY(' + (first * rowHeight - top) + 'px)';
}

function updateLineMetrics(source) {
  lineCount = 1;
  for (let offset = source.indexOf('\n'); offset >= 0; offset = source.indexOf('\n', offset + 1)) lineCount++;
  gutter.style.setProperty('--digits', String(Math.max(2, String(lineCount).length)));
}

function paintImmediate() {
  renderFrame = 0;
  const source = field.value;
  updateLineMetrics(source);
  paintCode(source);
  syncScroll();
}

function paintForInput() {
  renderFrame = 0;
  const source = field.value;
  updateLineMetrics(source);
  syncScroll();
  if (source.length > maxHighlightedLength || isComposing) {
    field.classList.remove('highlighted');
    codeLayer.replaceChildren();
    return;
  }
  if (source.length <= largeHighlightThreshold) {
    paintCode(source);
    return;
  }
  field.classList.remove('highlighted');
  clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => {
    paintCode(field.value);
  }, largeHighlightDebounceMs);
}

function schedulePaint() {
  if (!renderFrame) renderFrame = requestAnimationFrame(paintForInput);
  clearTimeout(statsTimer);
  statsTimer = setTimeout(reportStats, 160);
  clearTimeout(checkpointTimer);
  checkpointTimer = setTimeout(reportCheckpoint, checkpointIdleMs);
}

let connected = false;

async function connectEditor() {
  if (connected) return true;
  const acknowledged = await reportCheckpoint();
  if (acknowledged && !connected) {
    connected = true;
    field.readOnly = initialReadOnly;
  }
  return connected;
}

window.workerEditor = {
  connect: connectEditor,
  read() { return field.value; },
  replace(source, expected = field.value) {
    if (isComposing) throw new Error('请先完成当前输入');
    if (field.value !== expected) return false;
    field.value = source;
    field.setSelectionRange(0, 0);
    field.scrollTo(0, 0);
    paintImmediate();
    reportCheckpoint();
    return true;
  },
  setReadOnly(value) {
    if (value && isComposing) throw new Error('请先完成当前输入');
    if (value) field.blur();
    field.readOnly = value;
    return true;
  },
  setBaseline(source) {
    baseline = source;
    reportStats();
    return true;
  },
};

field.addEventListener('scroll', syncScroll, { passive: true });
field.addEventListener('input', schedulePaint);
field.addEventListener('blur', reportCheckpoint);
field.addEventListener('compositionstart', () => { isComposing = true; paintImmediate(); });
field.addEventListener('compositionend', () => { isComposing = false; schedulePaint(); });
window.addEventListener('resize', syncScroll);
paintImmediate();
void connectEditor();
`

function getEditorPaletteCss(): string {
  return (["light", "dark"] as const).map(scheme => {
    const isDark = scheme === "dark"
    const tokens = Object.entries(SOURCE_CODE_COLORS[scheme])
      .map(([kind, value]) => `.${kind} { color: ${value}; }`).join("\n")
    return `@media (prefers-color-scheme: ${scheme}) {
      :root {
        --surface: ${SOURCE_PAGE_BACKGROUND[scheme]};
        --ink: ${isDark ? "#E6EDF3" : "#24292F"};
        --muted: ${isDark ? "#99A5B7" : "#687383"};
        --rule: ${isDark ? "#283244" : "#E4E8F0"};
        --caret: ${isDark ? "#93C5FD" : "#215C9D"};
      }
      ${tokens}
    }`
  }).join("\n")
}

function serializeEditorSource(source: string): string {
  return JSON.stringify(normalizeEditorSource(source)).replace(/</g, "\\u003c")
}

export function buildWorkerEditorHtml(source: string, options?: { baseline: string; isReadOnly: boolean }): string {
  const seed = serializeEditorSource(source)
  const baseline = options && options.baseline !== source ? serializeEditorSource(options.baseline) : "initialSource"
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" />
<style>
  :root { color-scheme: light dark; -webkit-text-size-adjust: none; text-size-adjust: none; }
  ${getEditorPaletteCss()}
  * { box-sizing: border-box; }
  html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }
  body { display: flex; background: var(--surface); color: var(--ink); }
  .gutter, .highlight-code, textarea {
    font: 13px/21px Menlo, ui-monospace, monospace;
    font-variant-ligatures: none; letter-spacing: 0; tab-size: 2; white-space: pre;
  }
  .gutter { width: calc(var(--digits, 2) * 1ch + 19px); flex: none; overflow: hidden; }
  .gutter { border-right: 1px solid var(--rule); color: var(--muted); user-select: none; }
  .line-numbers { padding: 12px 8px 0 0; text-align: right; }
  .editor { position: relative; flex: 1; min-width: 0; height: 100%; overflow: hidden; }
  .highlight-code, textarea { margin: 0; padding: 12px 12px 28px; }
  .highlight-code { position: absolute; inset: 0 auto auto 0; pointer-events: none; }
  textarea {
    position: relative; display: block; width: 100%; height: 100%; resize: none; appearance: none;
    border: 0; border-radius: 0; outline: none; background: transparent; color: var(--ink);
    caret-color: var(--caret); overflow: auto; overscroll-behavior: contain;
  }
  textarea.highlighted { color: transparent; -webkit-text-fill-color: transparent; }
  .editor:not(:has(.highlighted)) .highlight-code { visibility: hidden; }
</style>
</head>
<body>
  <aside class="gutter" aria-hidden="true"><div class="line-numbers"></div></aside>
  <main class="editor">
    <pre class="highlight-code" aria-hidden="true"></pre>
    <textarea aria-label="Worker 源码" dir="ltr" wrap="off" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" readonly></textarea>
  </main>
  <script>
    const initialSource = ${seed};
    const initialBaseline = ${baseline};
    const initialReadOnly = ${options?.isReadOnly === true};
    document.querySelector('textarea').value = initialSource;
  </script>
  <script>${EDITOR_SCRIPT}</script>
</body>
</html>`
}
