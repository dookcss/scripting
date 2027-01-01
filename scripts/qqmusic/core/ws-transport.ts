import { createLogger } from "./logger"
import { base64ToBytes, bytesToBase64 } from "./mqtt5"

const log = createLogger("ws")

export type WsTransportKind = "webview" | "native"

export interface BinaryWebSocket {
  readonly transport: WsTransportKind
  send(data: Uint8Array): void
  close(): void
  onMessage(handler: (data: Uint8Array) => void): void
  onClose(handler: (reason: string) => void): void
  onError(handler: (error: string) => void): void
}

function toUint8Array(raw: unknown): Uint8Array | null {
  if (!raw) return null
  if (raw instanceof Uint8Array) return raw
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw)
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  }
  if (Array.isArray(raw)) {
    return new Uint8Array(raw as number[])
  }
  if (typeof raw === "object" && typeof (raw as any).toBase64String === "function") {
    return base64ToBytes((raw as any).toBase64String())
  }
  if (typeof raw === "string") {
    const out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i) & 0xff
    return out
  }
  return null
}

export async function openWebViewBridgeWebSocket(
  url: string,
  protocols: string[],
  timeoutMs: number,
): Promise<BinaryWebSocket> {
  if (typeof WebViewController === "undefined") {
    throw new Error("WebViewController unavailable")
  }

  const controller = new WebViewController({ ephemeral: true })
  let closed = false
  let pollTimer: ReturnType<typeof setInterval> | null = null
  const messageHandlers: Array<(data: Uint8Array) => void> = []
  const closeHandlers: Array<(reason: string) => void> = []
  const errorHandlers: Array<(error: string) => void> = []

  const cleanup = () => {
    if (closed) return
    closed = true
    if (pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    try {
      void controller.evaluateJavaScript("if (window.__qmWs) window.__qmWs.close(); return true;").catch(() => {})
    } catch (_) {}
    try { controller.dispose() } catch (_) {}
  }

  try {
    if (typeof (controller as any).loadHTML === "function") {
      try {
        await (controller as any).loadHTML("<!doctype html><html><body></body></html>", "https://y.qq.com/")
      } catch {
        await (controller as any).loadHTML("<!doctype html><html><body></body></html>")
      }
    } else {
      await controller.loadURL("about:blank")
    }

    const bootstrap = `
      return (function() {
        var queue = [];
        var state = { open: false, closed: false, error: "", protocol: "", closeReason: "" };
        var ws = new WebSocket(${JSON.stringify(url)}, ${JSON.stringify(protocols)});
        ws.binaryType = "arraybuffer";
        function abToB64(ab) {
          var bytes = new Uint8Array(ab);
          var bin = "";
          for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          return btoa(bin);
        }
        function b64ToAb(b64) {
          var bin = atob(b64);
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return bytes.buffer;
        }
        ws.onopen = function() {
          state.open = true;
          state.protocol = ws.protocol || "";
        };
        ws.onmessage = function(e) {
          if (e.data instanceof ArrayBuffer) {
            queue.push(abToB64(e.data));
          } else if (typeof e.data === "string") {
            queue.push(btoa(unescape(encodeURIComponent(e.data))));
          }
        };
        ws.onerror = function() { state.error = "WebView WebSocket error"; };
        ws.onclose = function(e) {
          state.closed = true;
          state.closeReason = "code=" + (e && e.code ? e.code : 0) + (e && e.reason ? " " + e.reason : "");
        };
        window.__qmWs = ws;
        window.__qmWsSend = function(b64) {
          if (ws.readyState === 1) {
            ws.send(b64ToAb(b64));
            return 1;
          }
          return 0;
        };
        window.__qmWsPoll = function() {
          var batch = queue.splice(0, queue.length);
          return JSON.stringify({
            open: state.open,
            closed: state.closed,
            error: state.error,
            protocol: state.protocol,
            closeReason: state.closeReason,
            messages: batch
          });
        };
        return "ok";
      })()
    `
    const bootRes = await controller.evaluateJavaScript<string>(bootstrap)
    if (bootRes !== "ok") log.warn(`WebView WS 引导返回：${String(bootRes)}`)

    const deadline = Date.now() + timeoutMs
    let negotiatedProtocol = ""
    while (Date.now() < deadline && !closed) {
      const raw = await controller.evaluateJavaScript<string>("return window.__qmWsPoll ? window.__qmWsPoll() : ''")
      const parsed = (typeof raw === "string" && raw) ? JSON.parse(raw) : null
      if (parsed?.error) throw new Error(parsed.error)
      if (parsed?.closed) throw new Error(`WebView WS 在握手阶段关闭（${parsed.closeReason || "unknown"}）`)
      if (parsed?.open) {
        negotiatedProtocol = String(parsed.protocol || "")
        const initialMessages: string[] = Array.isArray(parsed.messages) ? parsed.messages : []
        if (initialMessages.length) {
          setTimeout(() => {
            for (const b64 of initialMessages) {
              const bytes = base64ToBytes(b64)
              for (const h of messageHandlers) {
                try { h(bytes) } catch (_) {}
              }
            }
          }, 0)
        }
        break
      }
      await new Promise<void>(resolve => setTimeout(resolve, 100))
    }

    if (Date.now() >= deadline) {
      throw new Error("WebView WebSocket 连接超时")
    }

    log.info(`已通过离屏 WebView 桥建立 WebSocket 连接（protocol=${negotiatedProtocol || "none"}）`)

    let polling = false
    pollTimer = setInterval(() => {
      if (closed || polling) return
      polling = true
      void controller.evaluateJavaScript<string>("return window.__qmWsPoll ? window.__qmWsPoll() : ''").then(raw => {
        if (closed || typeof raw !== "string" || !raw) return
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed.messages)) {
          for (const b64 of parsed.messages) {
            const bytes = base64ToBytes(b64)
            for (const h of messageHandlers) {
              try { h(bytes) } catch (err) { log.warn(`WebView WS 消息处理异常：${String(err)}`) }
            }
          }
        }
        if (parsed.error) {
          for (const h of errorHandlers) {
            try { h(parsed.error) } catch (_) {}
          }
        }
        if (parsed.closed) {
          const reason = String(parsed.closeReason || "closed")
          cleanup()
          for (const h of closeHandlers) {
            try { h(reason) } catch (_) {}
          }
        }
      }).catch(err => {
        if (!closed) log.warn(`WebView WS 轮询异常：${String(err)}`)
      }).finally(() => {
        polling = false
      })
    }, 120)

    return {
      transport: "webview",
      send(data: Uint8Array) {
        if (closed) return
        const b64 = bytesToBase64(data)
        void controller.evaluateJavaScript<number>(`return window.__qmWsSend ? window.__qmWsSend(${JSON.stringify(b64)}) : 0`).catch(err => {
          log.warn(`WebView WS 发送失败：${String(err)}`)
        })
      },
      close: cleanup,
      onMessage(handler) { messageHandlers.push(handler) },
      onClose(handler) { closeHandlers.push(handler) },
      onError(handler) { errorHandlers.push(handler) },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}

export function openNativeWebSocket(
  url: string,
  protocols: string[],
  timeoutMs: number,
): Promise<BinaryWebSocket> {
  return new Promise((resolve, reject) => {
    const WsCtor = (globalThis as any).WebSocket
    if (typeof WsCtor !== "function") {
      reject(new Error("WebSocket constructor unavailable"))
      return
    }

    let settled = false
    let closed = false
    const messageHandlers: Array<(data: Uint8Array) => void> = []
    const closeHandlers: Array<(reason: string) => void> = []
    const errorHandlers: Array<(error: string) => void> = []

    const ws = new WsCtor(url, protocols)
    try {
      ws.binaryType = "arraybuffer"
    } catch (_) {}

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { ws.close() } catch (_) {}
      reject(new Error("WebSocket 连接超时"))
    }, timeoutMs)

    const adapter: BinaryWebSocket = {
      transport: "native",
      send(data: Uint8Array) {
        if (closed) return
        try {
          ws.send(data)
        } catch {
          const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
          ws.send(copy)
        }
      },
      close() {
        if (closed) return
        closed = true
        try { ws.close() } catch (_) {}
      },
      onMessage(handler) { messageHandlers.push(handler) },
      onClose(handler) { closeHandlers.push(handler) },
      onError(handler) { errorHandlers.push(handler) },
    }

    ws.onopen = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      log.info(`已通过原生 WebSocket 建立连接（protocol=${String(ws.protocol || "none")}）`)
      resolve(adapter)
    }

    ws.onmessage = (event: any) => {
      const raw = event?.data
      const payload = toUint8Array(raw)
      if (!payload) {
        if (raw && typeof raw.arrayBuffer === "function") {
          void raw.arrayBuffer().then((ab: ArrayBuffer) => {
            const bytes = new Uint8Array(ab)
            for (const h of messageHandlers) {
              try { h(bytes) } catch (err) { log.warn(`WS 消息处理异常：${String(err)}`) }
            }
          }).catch(() => {})
        } else {
          log.warn(`原生 WS 收到未知类型消息：${typeof raw}`)
        }
        return
      }
      for (const h of messageHandlers) {
        try { h(payload) } catch (err) { log.warn(`WS 消息处理异常：${String(err)}`) }
      }
    }

    ws.onerror = (event: any) => {
      const reason = String(event?.message ?? event?.type ?? "WebSocket error")
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error(reason))
        return
      }
      for (const h of errorHandlers) {
        try { h(reason) } catch (_) {}
      }
    }

    ws.onclose = (event: any) => {
      closed = true
      const reason = `code=${event?.code ?? 0} ${event?.reason ?? ""}`.trim()
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error(`WebSocket 在握手阶段关闭（${reason}）`))
        return
      }
      for (const h of closeHandlers) {
        try { h(reason) } catch (_) {}
      }
    }
  })
}

export async function openBinaryWebSocket(
  url: string,
  protocols: string[] = ["mqtt"],
  timeoutMs = 12_000,
  kind: WsTransportKind = "webview",
): Promise<BinaryWebSocket> {
  if (kind === "webview") {
    return openWebViewBridgeWebSocket(url, protocols, timeoutMs)
  }
  return openNativeWebSocket(url, protocols, timeoutMs)
}
