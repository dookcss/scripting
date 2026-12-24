import { Script, fetch } from "scripting"

const CM_VERSION = 6
const CM_DIR = `${Script.directory}/assets/cm`
const MANIFEST_PATH = `${CM_DIR}/manifest.json`
const BUNDLE_PATH = `${CM_DIR}/bundle.js`
const ESM_BASE = "https://esm.sh"

const ENTRY_MODULES: Array<{ name: string; path: string; symbols: string[] }> = [
  { name: "codemirror@6.0.2", path: "es2022/codemirror.mjs", symbols: ["EditorView", "basicSetup", "minimalSetup"] },
  { name: "@codemirror/state@6.7.4", path: "es2022/state.mjs", symbols: ["EditorState"] },
  { name: "@codemirror/language@6.12.4", path: "es2022/language.mjs", symbols: ["StreamLanguage"] },
  { name: "@codemirror/lang-javascript@6.2.5", path: "es2022/lang-javascript.mjs", symbols: ["javascript"] },
  { name: "@codemirror/lang-python@6.2.1", path: "es2022/lang-python.mjs", symbols: ["python"] },
  { name: "@codemirror/lang-json@6.0.2", path: "es2022/lang-json.mjs", symbols: ["json"] },
  { name: "@codemirror/lang-html@6.4.12", path: "es2022/lang-html.mjs", symbols: ["html"] },
  { name: "@codemirror/lang-css@6.3.1", path: "es2022/lang-css.mjs", symbols: ["css"] },
  { name: "@codemirror/lang-markdown@6.5.2", path: "es2022/lang-markdown.mjs", symbols: ["markdown"] },
  { name: "@codemirror/lang-yaml@6.1.3", path: "es2022/lang-yaml.mjs", symbols: ["yaml"] },
  { name: "@codemirror/legacy-modes@6.4.3", path: "es2022/mode/shell.mjs", symbols: ["shell"] },
  { name: "@codemirror/legacy-modes@6.4.3", path: "es2022/mode/properties.mjs", symbols: ["properties"] },
  { name: "@codemirror/theme-one-dark@6.1.3", path: "es2022/theme-one-dark.mjs", symbols: ["oneDark"] },
  { name: "@codemirror/search@6.7.1", path: "es2022/search.mjs", symbols: ["search", "openSearchPanel", "closeSearchPanel"] },
]

const FROM_RE = /from\s*["']([^"']+)["']/g
const DYN_IMPORT_RE = /import\s*\(\s*["']([^"']+)["']\s*\)/g
const SIDE_IMPORT_RE = /(^|[;\n])\s*import\s*["']([^"']+)["']/g

function isModuleRef(ref: string): boolean {
  if (/^https?:\/\//.test(ref)) return true
  if (/[{};$,\s]/.test(ref)) return false
  return (
    ref.startsWith("/") ||
    ref.startsWith("./") ||
    ref.startsWith("../") ||
    /^[a-zA-Z@]/.test(ref)
  )
}

function resolveRef(baseUrl: string, ref: string): string {
  if (/^https?:\/\//.test(ref)) return ref
  if (ref.startsWith("/")) return ESM_BASE + ref
  const basePath = baseUrl.split("?")[0]
  const dir = basePath.slice(0, basePath.lastIndexOf("/") + 1)
  const parts = (dir + ref).split("/")
  const out: string[] = []
  for (const p of parts) {
    if (!p || p === ".") continue
    if (p === "..") out.pop()
    else out.push(p)
  }
  return ESM_BASE + "/" + out.join("/")
}

function localPathOf(url: string): string {
  return url
    .split("?")[0]
    .replace(/^https?:\/\/[^/]+/, "")
    .replace(/^\//, "")
}

function scanRefs(content: string): string[] {
  const refs: string[] = []
  const collect = (ref: string) => {
    if (isModuleRef(ref)) refs.push(ref)
  }
  content.replace(FROM_RE, (_m, ref) => { collect(ref); return _m })
  content.replace(DYN_IMPORT_RE, (_m, ref) => { collect(ref); return _m })
  content.replace(SIDE_IMPORT_RE, (_m, _p, ref) => { collect(ref); return _m })
  return refs
}

function transformModule(
  content: string,
  currentLocal: string,
  localOfUrl: Map<string, string>,
): string {
  let code = content.replace(/\/\/# sourceMappingURL=.*$/, "").trim()

  const resolveModuleId = (ref: string): string => {
    const abs = resolveRef("https://esm.sh/" + currentLocal, ref)
    const local = localOfUrl.get(abs.split("?")[0])
    if (!local) throw new Error(`无法解析引用 ${ref}（来自 ${currentLocal}）`)
    return local
  }

  code = code.replace(/\bimport\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g, (m, names, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    const renamed = names.replace(/([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)(?=[,}]|$)/g, "$1:$2")
    return `const {${renamed}}=__req(${JSON.stringify(id)});`
  })
  code = code.replace(/\bimport\s+([A-Za-z_$][\w$]*)\s+from\s*["']([^"']+)["']/g, (m, name, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    return `const ${name}=__req(${JSON.stringify(id)}).default;`
  })
  code = code.replace(/\bimport\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s+from\s*["']([^"']+)["']/g, (m, name, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    return `const ${name}=__req(${JSON.stringify(id)});`
  })
  code = code.replace(/\bimport\s*["']([^"']+)["']/g, (m, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    return `__req(${JSON.stringify(id)});`
  })

  code = code.replace(/\bexport\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g, (m, names, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    const parts = names.split(",").map((s: string) => s.trim()).filter(Boolean)
    return parts.map((p: string) => {
      const mm = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(p)
      if (!mm) throw new Error(`无法解析导出语法：${p}（来自 ${currentLocal}）`)
      return `exports.${mm[2] || mm[1]}=__req(${JSON.stringify(id)}).${mm[1]};`
    }).join("")
  })
  code = code.replace(/\bexport\s*\*\s*from\s*["']([^"']+)["']/g, (m, ref) => {
    if (!isModuleRef(ref)) return m
    const id = resolveModuleId(ref)
    return `Object.assign(exports,__req(${JSON.stringify(id)}));`
  })
  code = code.replace(/\bexport\s*\{([^}]*)\};?/g, (_m, names) => {
    const parts = names.split(",").map((s: string) => s.trim()).filter(Boolean)
    return parts.map((p: string) => {
      const mm = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(p)
      if (!mm) throw new Error(`无法解析导出语法：${p}（来自 ${currentLocal}）`)
      return `exports.${mm[2] || mm[1]}=${mm[1]};`
    }).join("")
  })
  code = code.replace(/\bexport\s+default\s+/g, "exports.default=")

  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, "")
  const leftover = /(^|[;{}])\s*(import|export)\s*(?![A-Za-z0-9_$])/.exec(stripped)
  if (leftover) {
    const at = Math.max(0, leftover.index - 60)
    throw new Error(
      `模块 ${currentLocal} 转换后残留：${leftover[0].trim()} … ${JSON.stringify(code.slice(at, leftover.index + 40))}`,
    )
  }

  return code
}

async function fetchText(url: string): Promise<{ content: string; finalUrl: string }> {
  const res = await fetch(url, { headers: { Accept: "*/*" } })
  if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}：${url}`)
  return { content: await res.text(), finalUrl: res.url || url }
}

async function writeCacheFiles(bundle: string, files: string[]): Promise<void> {
  await FileManager.createDirectory(CM_DIR, true)
  await FileManager.writeAsString(BUNDLE_PATH, bundle)
  const manifest = { version: CM_VERSION, files, bytes: bundle.length }
  await FileManager.writeAsString(MANIFEST_PATH, JSON.stringify(manifest))
}

async function rebuildCache(): Promise<void> {
  const localOfUrl = new Map<string, string>()
  const moduleContents = new Map<string, string>()
  const visited = new Set<string>()
  const missing: string[] = []

  async function fetchModule(url: string): Promise<string> {
    let cur = url
    const aliases: string[] = []
    for (let hop = 0; hop < 8; hop++) {
      const key = cur.split("?")[0]
      aliases.push(key)
      const cached = localOfUrl.get(key)
      if (cached) {
        for (const a of aliases) localOfUrl.set(a, cached)
        return cached
      }

      const { content, finalUrl } = await fetchText(cur)
      const local = localPathOf(finalUrl)
      if (visited.has(local)) {
        for (const a of aliases) localOfUrl.set(a, local)
        return local
      }
      visited.add(local)
      for (const a of aliases) localOfUrl.set(a, local)

      moduleContents.set(local, content)
      const refs = scanRefs(content)
      for (const ref of refs) {
        try {
          await fetchModule(resolveRef(finalUrl, ref))
        } catch (e) {
          missing.push(`${ref}：${e instanceof Error ? e.message : String(e)}`)
        }
      }
      return local
    }
    throw new Error(`模块解析跳转过多：${url}`)
  }

  for (const mod of ENTRY_MODULES) {
    await fetchModule(`${ESM_BASE}/${mod.name}/${mod.path}`)
  }

  if (missing.length > 0) {
    throw new Error(`部分模块下载失败：${missing.join("；")}`)
  }

  const lines: string[] = []
  lines.push("(function(){")
  lines.push("var __mods={};")
  lines.push("function __def(id,fn){__mods[id]={fn:fn,exports:{},loaded:false};}")
  lines.push("function __req(id){var m=__mods[id];if(!m)throw new Error('missing module '+id);if(!m.loaded){m.loaded=true;m.fn(m.exports,__req);}return m.exports;}")
  for (const [local, text] of moduleContents) {
    const code = transformModule(text, local, localOfUrl)
    lines.push(`__def(${JSON.stringify(local)},function(exports,__req){`)
    lines.push(code)
    lines.push("});")
  }

  const entryUrl = `${ESM_BASE}/${ENTRY_MODULES[0].name}/${ENTRY_MODULES[0].path}`
  const entry = localOfUrl.get(entryUrl.split("?")[0])
  if (!entry) throw new Error(`入口模块映射缺失：${entryUrl}`)
  const extras = ENTRY_MODULES
    .map(m => `${ESM_BASE}/${m.name}/${m.path}`)
    .map(u => localOfUrl.get(u.split("?")[0]))
    .filter((l): l is string => !!l && l !== entry)

  const VIEW_IMPL_RE = /^@codemirror\/view@[\d.]+\/es2022\/view\.mjs$/
  const viewImpls = [...visited].filter(id => VIEW_IMPL_RE.test(id))
  if (viewImpls.length !== 1) {
    throw new Error(`@codemirror/view 实现模块数量异常（期望 1，实际 ${viewImpls.length}）：${viewImpls.join(", ")}`)
  }
  const viewImpl = viewImpls[0]
  if (!extras.includes(viewImpl) && viewImpl !== entry) extras.push(viewImpl)

  const STATE_IMPL_RE = /^@codemirror\/state@[\d.]+\/es2022\/state\.mjs$/
  const stateImpls = [...visited].filter(id => STATE_IMPL_RE.test(id))
  if (stateImpls.length !== 1) {
    throw new Error(`@codemirror/state 实现模块数量异常（期望 1，实际 ${stateImpls.length}）：${stateImpls.join(", ")}`)
  }

  const LANG_IMPL_RE = /^@codemirror\/language@[\d.]+\/es2022\/language\.mjs$/
  const langImpls = [...visited].filter(id => LANG_IMPL_RE.test(id))
  if (langImpls.length !== 1) {
    throw new Error(`@codemirror/language 实现模块数量异常（期望 1，实际 ${langImpls.length}）：${langImpls.join(", ")}`)
  }

  lines.push(
    `window.__CM=Object.assign({},__req(${JSON.stringify(entry)})` +
    extras.map(l => `,__req(${JSON.stringify(l)})`).join("") + ");"
  )
  lines.push("})();")

  const bundle = lines.join("\n")

  await writeCacheFiles(bundle, [...visited])
}

export async function isCmCacheValid(): Promise<boolean> {
  if (!FileManager.existsSync(MANIFEST_PATH)) return false
  if (!FileManager.existsSync(BUNDLE_PATH)) return false
  try {
    const text = await FileManager.readAsString(MANIFEST_PATH)
    const m = JSON.parse(text) as { version?: number; bytes?: number }
    if (m?.version !== CM_VERSION) return false
    if (typeof m.bytes === "number" && m.bytes > 0) {
      const bundle = await FileManager.readAsString(BUNDLE_PATH)
      return bundle.length === m.bytes
    }
    return true
  } catch {
    return false
  }
}

export async function ensureCmCache(): Promise<boolean> {
  if (await isCmCacheValid()) return true
  await rebuildCache()
  return false
}
