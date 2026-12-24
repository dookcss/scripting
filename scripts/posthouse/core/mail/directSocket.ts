import { Buffer } from "node:buffer"
import { createConnection, type Socket } from "node:net"
import { connect as connectTls, type TLSSocket } from "node:tls"

const DEFAULT_CONNECT_TIMEOUT_MS = 20_000
const DEFAULT_READ_TIMEOUT_MS = 45_000

export class DirectMailError extends Error {
  readonly stage: string
  readonly kind: "auth" | "network" | "timeout" | "validation" | "server"

  constructor(
    stage: string,
    message: string,
    kind: "auth" | "network" | "timeout" | "validation" | "server" = "server",
  ) {
    super(message)
    this.name = "DirectMailError"
    this.stage = stage
    this.kind = kind
  }
}

type Waiter = {
  check: () => boolean
  reject: (error: Error) => void
}

function normalizeSocketError(host: string, port: number, error: unknown): DirectMailError {
  if (error instanceof DirectMailError) return error
  const raw = error instanceof Error ? error.message : String(error)
  const lower = raw.toLowerCase()
  const code = (error as { code?: string } | null)?.code ?? ""

  if (lower.includes("timed out") || lower.includes("timeout") || code === "ETIMEDOUT") {
    return new DirectMailError("connect", `连接 ${host}:${port} 超时，请检查网络或端口配置`, "timeout")
  }
  if (code === "ERR_TLS_CERT_VERIFY_FAILED" || lower.includes("certificate")) {
    return new DirectMailError(
      "tls",
      `服务器 ${host}:${port} TLS 证书校验失败，已拒绝不安全连接`,
      "network",
    )
  }
  if (code === "ERR_PRO_REQUIRED") {
    return new DirectMailError(
      "permission",
      "当前运行环境未授权原生 TCP/TLS 直连能力",
      "validation",
    )
  }
  if (code === "ECONNREFUSED" || lower.includes("refused")) {
    return new DirectMailError("connect", `无法连接到 ${host}:${port}（连接被拒绝）`, "network")
  }
  return new DirectMailError("network", `直连 ${host}:${port} 失败：${raw}`, "network")
}

export class DirectSocketClient {
  private socket: Socket | TLSSocket
  private chunks: Uint8Array[] = []
  private headOffset = 0
  private bufferedLength = 0
  private waiter: Waiter | null = null
  private closed = false
  private terminalError: Error | null = null
  private readonly host: string
  private readonly port: number
  private readonly readTimeoutMs: number
  readonly ready: Promise<void>

  constructor(options: {
    host: string
    port: number
    useTls: boolean
    connectTimeoutMs?: number
    readTimeoutMs?: number
  }) {
    this.host = options.host.trim()
    this.port = Number(options.port)
    this.readTimeoutMs = Math.max(5_000, options.readTimeoutMs ?? DEFAULT_READ_TIMEOUT_MS)
    const connectTimeoutMs = Math.max(5_000, options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS)

    if (!this.host) {
      throw new DirectMailError("validation", "服务器主机地址不能为空", "validation")
    }
    if (!Number.isInteger(this.port) || this.port < 1 || this.port > 65535) {
      throw new DirectMailError("validation", `端口号无效：${options.port}`, "validation")
    }

    let createdSocket: Socket | TLSSocket
    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false
      const failOnce = (err: unknown) => {
        if (settled) return
        settled = true
        const mapped = normalizeSocketError(this.host, this.port, err)
        this.terminalError = mapped
        this.closed = true
        try {
          createdSocket?.destroy()
        } catch {

        }
        reject(mapped)
      }

      const succeedOnce = () => {
        if (settled) return
        settled = true
        createdSocket.setTimeout(0)
        createdSocket.removeListener("error", failOnce)
        resolve()
      }

      if (options.useTls) {
        createdSocket = connectTls(
          {
            host: this.host,
            port: this.port,
            servername: this.host,
          },
          succeedOnce,
        )
      } else {
        createdSocket = createConnection(
          {
            host: this.host,
            port: this.port,
            noDelay: true,
          },
          succeedOnce,
        )
      }

      createdSocket.once("error", failOnce)
      createdSocket.setTimeout(connectTimeoutMs, () => {
        const timeoutErr = new DirectMailError(
          "connect",
          `连接 ${this.host}:${this.port} 超时`,
          "timeout",
        )
        createdSocket.destroy(timeoutErr)
        failOnce(timeoutErr)
      })
    })

    this.socket = createdSocket!
    this.bindHandlers()
  }

  private bindHandlers(): void {
    this.socket.on("data", (chunk: Uint8Array | string) => {
      const piece =
        typeof chunk === "string"
          ? new TextEncoder().encode(chunk)
          : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength).slice()
      if (piece.length === 0) return
      this.chunks.push(piece)
      this.bufferedLength += piece.length
      this.flushWaiter()
    })

    this.socket.on("error", (err: Error) => {
      const mapped = normalizeSocketError(this.host, this.port, err)
      this.terminalError = mapped
      this.closed = true
      this.failWaiter(mapped)
    })

    this.socket.on("close", () => {
      this.closed = true
      if (this.waiter) {
        this.failWaiter(
          this.terminalError ??
            new DirectMailError("network", `与 ${this.host}:${this.port} 的连接已关闭`, "network"),
        )
      }
    })
  }

  private flushWaiter(): void {
    const active = this.waiter
    if (!active) return
    if (active.check()) {
      this.waiter = null
    }
  }

  private failWaiter(error: Error): void {
    const active = this.waiter
    if (!active) return
    this.waiter = null
    active.reject(error)
  }

  private waitFor(check: () => boolean, label: string): Promise<void> {
    if (check()) return Promise.resolve()
    if (this.closed) {
      return Promise.reject(
        this.terminalError ??
          new DirectMailError("network", `${label}失败：连接已断开`, "network"),
      )
    }

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter) this.waiter = null
        const timeoutErr = new DirectMailError(
          "read",
          `等待 ${this.host}:${this.port} ${label}超时`,
          "timeout",
        )
        this.destroy()
        reject(timeoutErr)
      }, this.readTimeoutMs)

      this.waiter = {
        check: () => {
          if (!check()) return false
          clearTimeout(timer)
          resolve()
          return true
        },
        reject: (err: Error) => {
          clearTimeout(timer)
          reject(err)
        },
      }
    })
  }

  async write(data: string | Uint8Array): Promise<void> {
    await this.ready
    if (this.closed) {
      throw (
        this.terminalError ??
        new DirectMailError("write", `连接已关闭，无法写入 ${this.host}:${this.port}`, "network")
      )
    }

    const payload: string | Uint8Array =
      typeof data === "string"
        ? data
        : new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength)
    await new Promise<void>((resolve, reject) => {
      const ok = this.socket.write(payload as Uint8Array, err => {
        if (err) reject(normalizeSocketError(this.host, this.port, err))
        else resolve()
      })
      if (!ok && this.closed) {
        reject(
          this.terminalError ??
            new DirectMailError("write", `写入失败：连接已关闭`, "network"),
        )
      }
    })
  }

  private findByte(target: number): number {
    let scanned = 0
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i]
      const start = i === 0 ? this.headOffset : 0
      const idx = chunk.indexOf(target, start)
      if (idx >= 0) {
        return scanned + (idx - start)
      }
      scanned += chunk.length - start
    }
    return -1
  }

  private consumeBytes(count: number): Uint8Array {
    if (count <= 0) return new Uint8Array(0)
    const out = new Uint8Array(count)
    let written = 0

    while (written < count && this.chunks.length > 0) {
      const head = this.chunks[0]
      const available = head.length - this.headOffset
      const take = Math.min(count - written, available)
      out.set(head.subarray(this.headOffset, this.headOffset + take), written)
      written += take
      this.bufferedLength -= take

      if (this.headOffset + take >= head.length) {
        this.chunks.shift()
        this.headOffset = 0
      } else {
        this.headOffset += take
      }
    }
    return out
  }

  async readLineBytes(): Promise<Uint8Array> {
    await this.ready
    let newlineIndex = -1
    await this.waitFor(() => {
      newlineIndex = this.findByte(0x0a)
      return newlineIndex >= 0
    }, "响应行")

    return this.consumeBytes(newlineIndex + 1)
  }

  async readLineText(): Promise<string> {
    const line = await this.readLineBytes()
    return new TextDecoder("utf-8").decode(line)
  }

  async readExactBytes(length: number): Promise<Uint8Array> {
    await this.ready
    if (length <= 0) return new Uint8Array(0)

    await this.waitFor(() => this.bufferedLength >= length, `数据体（${length} 字节）`)
    return this.consumeBytes(length)
  }

  destroy(): void {
    this.closed = true
    if (this.waiter) {
      this.failWaiter(new DirectMailError("network", "连接已主动关闭", "network"))
    }
    try {
      this.socket.destroy()
    } catch {

    }
  }
}
