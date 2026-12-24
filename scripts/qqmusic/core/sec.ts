import fs from "node:fs"
import { createLogger } from "./logger"
import { paths } from "./paths"

const log = createLogger("sec")

interface SecApi {
  sign: { getSecuritySign: (payload: string) => Promise<string> }
  seccgi: {
    encrypt: (payload: string) => Promise<string>
    decrypt: (data: Uint8Array) => Promise<string | Uint8Array>
  }
}

let cached: SecApi | null = null
let loading: Promise<SecApi | null> | null = null

function makeSandbox(): any {
  const storage = () => {
    const map: Record<string, string> = {}
    return {
      getItem: (key: string) => (map[key] === undefined ? null : map[key]),
      setItem: (key: string, value: string) => { map[key] = String(value) },
      removeItem: (key: string) => { delete map[key] },
    }
  }

  const g: any = {
    console, Math, JSON, Date, Object, Array, String, Number, Boolean, Symbol,
    Map, Set, Promise, Error, TypeError, RangeError, RegExp, Function,
    parseInt, parseFloat, isNaN, isFinite,
    Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
    Float32Array, Float64Array, ArrayBuffer, DataView,
    encodeURIComponent, decodeURIComponent, encodeURI, decodeURI,
    setTimeout, clearTimeout, setInterval, clearInterval,
    TextEncoder, TextDecoder,

    navigator: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      platform: "MacIntel",
      language: "zh-CN",
      languages: ["zh-CN"],
      hardwareConcurrency: 8,
      deviceMemory: 8,
    },
    screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 875, colorDepth: 24, pixelDepth: 24 },
    location: {
      href: "https://y.qq.com/n/ryqq/index",
      protocol: "https:",
      host: "y.qq.com",
      hostname: "y.qq.com",
      port: "",
      pathname: "/n/ryqq/index",
      search: "",
      hash: "",
    },
    matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {} }),
    performance: { now: () => Date.now(), timing: {} },
    localStorage: storage(),
    sessionStorage: storage(),
    crypto: (globalThis as any).crypto,
    WeakRef: (globalThis as any).WeakRef,
    FinalizationRegistry: (globalThis as any).FinalizationRegistry,
    URL: (globalThis as any).URL,
    URLSearchParams: (globalThis as any).URLSearchParams,
    Blob: (globalThis as any).Blob,
    AbortController: (globalThis as any).AbortController,
    structuredClone: (globalThis as any).structuredClone,
    btoa: toBase64,
    atob: fromBase64,
    document: {
      createElement: () => ({ style: {}, setAttribute() {}, getAttribute: () => null, appendChild() {}, href: "" }),
      cookie: "",
      head: { appendChild() {}, removeChild() {} },
      body: { appendChild() {}, removeChild() {}, style: {} },
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      readyState: "complete",
    },
    addEventListener() {},
    removeEventListener() {},
    FormData: function () {},
    Image: function () {},
    XMLHttpRequest: function () {
      (this as any).open = () => {}
      (this as any).send = () => {}
      (this as any).setRequestHeader = () => {}
    },
  }

  g.SuppressedError = function (message: any, suppressed: any, error: any) {
    this.message = message
    this.suppressed = suppressed
    this.error = error
  }
  g.AggregateError = function (errors: any, message: any) {
    this.errors = errors
    this.message = message
  }

  g.globalThis = g
  g.window = g
  g.self = g
  return g
}

function readAsset(name: string): string {
  const path = paths.asset(name)
  return fs.readFileSync(path, "utf8") as string
}

function toBase64(binary: string): string {
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index) & 0xff
  }
  return Data.fromUint8Array(bytes)?.toBase64String() ?? ""
}

function fromBase64(base64: string): string {
  const data = Data.fromBase64String(base64)
  if (!data) return ""
  const bytes = data.toUint8Array()
  if (!bytes) return ""
  let out = ""
  for (let index = 0; index < bytes.length; index++) {
    out += String.fromCharCode(bytes[index])
  }
  return out
}

let lastSandbox: any = null

export function peekSandbox(): any {
  return lastSandbox
}

export function loadSec(): Promise<SecApi | null> {
  if (cached) return Promise.resolve(cached)
  if (loading) return loading

  loading = (async () => {
    try {
      const factorySource = readAsset("sec-vm-factory.js")
      const bytecode = readAsset("sec-vm-bytecode.txt")

      const factory = (0, eval)("(" + factorySource + ")")
      const sandbox = makeSandbox()

      const entry = factory(bytecode, false)
      const runnable = entry(-1, [], sandbox, undefined)
      runnable.call(sandbox)

      const sign = sandbox.__TmeWebSec_sign
      const seccgi = sandbox.__TmeWebSec_seccgi
      if (!sign || !seccgi) {
        log.warn("虚拟机未产出 sign/seccgi")
        return null
      }

      lastSandbox = sandbox
      cached = { sign, seccgi }
      return cached
    } catch (error) {
      log.warn(`虚拟机启动失败：${String(error)}`)
      return null
    } finally {
      loading = null
    }
  })()

  return loading
}

export function gtk(key: string): number {
  let hash = 5381
  for (let index = 0; index < key.length; index++) {
    hash += (hash << 5) + key.charCodeAt(index)
    hash &= 0x7fffffff
  }
  return hash
}
