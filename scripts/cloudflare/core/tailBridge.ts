import type { ObservabilityRawEvent, TailEventMessage } from "../API"

const TAIL_BRIDGE_HANDLER = "workerTailBridge"
const TAIL_TRACE_SUBPROTOCOL = "trace-v1"
const BRIDGE_LOAD_TIMEOUT_MS = 8000
const WS_CONNECT_TIMEOUT_MS = 12000

export type TailBridgeProtocol = "observability" | "trace-v1"

export type TailBridgeHandlers = {
  onOpen?: () => void
  onEvent?: (event: TailEventMessage) => void
  onObservabilityEvent?: (event: ObservabilityRawEvent) => void
  onError?: (message: string) => void
  onClose?: (reason: string) => void
}

type BridgeWireMessage =
  | { type: "ready" }
  | { type: "open" }
  | { type: "message"; payload: string }
  | { type: "error"; message: string }
  | { type: "close"; code?: number; reason?: string; wasClean?: boolean }

function buildTailBridgeHtml(): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
(() => {
  const handlerName = ${JSON.stringify(TAIL_BRIDGE_HANDLER)};
  const protocolName = ${JSON.stringify(TAIL_TRACE_SUBPROTOCOL)};
  let socket = null;
  let activeGeneration = 0;
  let activeConnectTimer = 0;

  function emit(payload) {
    try {
      const receiver = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers[handlerName];
      if (receiver) receiver.postMessage(payload);
    } catch (_) {}
  }

  function closeSocket(code, reason) {
    activeGeneration += 1;
    if (activeConnectTimer) {
      clearTimeout(activeConnectTimer);
      activeConnectTimer = 0;
    }
    const prev = socket;
    socket = null;
    if (!prev) return;
    prev.onopen = null;
    prev.onmessage = null;
    prev.onerror = null;
    prev.onclose = null;
    try {
      if (prev.readyState === WebSocket.OPEN || prev.readyState === WebSocket.CONNECTING) {
        prev.close(code || 1000, reason || "closed");
      }
    } catch (_) {}
  }

  function parseText(data) {
    if (typeof data === "string") return Promise.resolve(data);
    if (data instanceof Blob) return data.text();
    if (data instanceof ArrayBuffer) return Promise.resolve(new TextDecoder().decode(data));
    return Promise.resolve(String(data || ""));
  }

  window.tailBridge = {
    connect(wsUrl, protocolMode, debug) {
      closeSocket(1000, "reconnect");
      const gen = activeGeneration;
      let opened = false;
      const useSubprotocol = protocolMode === "trace-v1";
      const connectTimer = setTimeout(() => {
        if (gen !== activeGeneration || opened) return;
        closeSocket(1000, "connect_timeout");
        emit({ type: "error", message: "实时日志连接超时，请检查网络或代理设置后重试" });
        emit({ type: "close", code: 4008, reason: "connect_timeout", wasClean: false });
      }, ${WS_CONNECT_TIMEOUT_MS});
      activeConnectTimer = connectTimer;

      try {
        const ws = useSubprotocol ? new WebSocket(wsUrl, protocolName) : new WebSocket(wsUrl);
        socket = ws;

        ws.onopen = () => {
          if (gen !== activeGeneration) return;
          opened = true;
          clearTimeout(connectTimer);
          if (useSubprotocol) {
            try {
              ws.send(JSON.stringify({ debug: Boolean(debug) }));
            } catch (err) {
              emit({ type: "error", message: String(err && err.message ? err.message : err) });
            }
          }
          emit({ type: "open" });
        };

        ws.onmessage = (evt) => {
          if (gen !== activeGeneration) return;
          parseText(evt.data).then((text) => {
            if (gen !== activeGeneration || !text) return;
            emit({ type: "message", payload: text });
          });
        };

        ws.onerror = () => {
          if (gen !== activeGeneration) return;
          clearTimeout(connectTimer);
          emit({ type: "error", message: "WebSocket 连接异常" });
        };

        ws.onclose = (evt) => {
          clearTimeout(connectTimer);
          if (gen !== activeGeneration) return;
          socket = null;
          emit({
            type: "close",
            code: evt && typeof evt.code === "number" ? evt.code : 0,
            reason: evt && evt.reason ? String(evt.reason) : "",
            wasClean: Boolean(evt && evt.wasClean),
          });
        };
        return true;
      } catch (err) {
        clearTimeout(connectTimer);
        emit({ type: "error", message: String(err && err.message ? err.message : err) });
        return false;
      }
    },
    disconnect() {
      closeSocket(1000, "client_stop");
      return true;
    },
  };

  emit({ type: "ready" });
})();
</script>
</body>
</html>`
}

export class WorkerTailBridge {
  private controller: WebViewController | null = null
  private readyPromise: Promise<void> | null = null
  private isDisposed = false
  private handlers: TailBridgeHandlers = {}

  setHandlers(handlers: TailBridgeHandlers): void {
    this.handlers = handlers
  }

  private async ensureReady(): Promise<WebViewController> {
    if (this.isDisposed) throw new Error("实时日志连接已销毁")
    if (this.controller && this.readyPromise) {
      await this.readyPromise
      return this.controller
    }

    const controller = new WebViewController({
      ephemeral: true,
      settings: { inactiveSchedulingPolicy: "none" },
    })
    this.controller = controller

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        reject(new Error("WebSocket 桥接初始化超时"))
      }, BRIDGE_LOAD_TIMEOUT_MS)

      const finishReady = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve()
      }

      const failReady = (reason: string) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error(reason))
      }

      void (async () => {
        try {
          await controller.addScriptMessageHandler<BridgeWireMessage, null>(
            TAIL_BRIDGE_HANDLER,
            msg => {
              this.handleBridgeMessage(msg, finishReady)
              return null
            },
          )
          await controller.addEventListener("webContentProcessTerminated", () => {
            this.resetController()
            this.handlers.onError?.("日志传输进程已中止，请重连")
            this.handlers.onClose?.("process_terminated")
          }).catch(() => {})

          const ok = await controller.loadHTML(
            buildTailBridgeHtml(),
            "https://dash.cloudflare.com/",
          )
          if (!ok) {
            failReady("WebSocket 桥接页面加载失败")
            return
          }
          const exists = await controller.evaluateJavaScript<boolean>(
            "return Boolean(window.tailBridge)",
          ).catch(() => false)
          if (exists) finishReady()
        } catch (err) {
          failReady(err instanceof Error ? err.message : String(err))
        }
      })()
    })

    try {
      await this.readyPromise
      return controller
    } catch (err) {
      this.resetController()
      throw err
    }
  }

  private handleBridgeMessage(msg: BridgeWireMessage, onReady: () => void): void {
    if (!msg || typeof msg !== "object") return
    if (msg.type === "ready") {
      onReady()
      return
    }
    if (msg.type === "open") {
      this.handlers.onOpen?.()
      return
    }
    if (msg.type === "message") {
      try {
        const parsed = JSON.parse(msg.payload) as Record<string, unknown>
        if (parsed && typeof parsed === "object") {
          if ("$workers" in parsed || "$metadata" in parsed) {
            this.handlers.onObservabilityEvent?.(parsed as ObservabilityRawEvent)
          } else {
            this.handlers.onEvent?.(parsed as unknown as TailEventMessage)
          }
        }
      } catch {
        this.handlers.onError?.("日志消息解析失败")
      }
      return
    }
    if (msg.type === "error") {
      this.handlers.onError?.(msg.message || "WebSocket 连接异常")
      return
    }
    if (msg.type === "close") {
      const codeText = msg.code ? ` (${msg.code})` : ""
      const detail = msg.reason ? `：${msg.reason}` : ""
      this.handlers.onClose?.(`连接已关闭${codeText}${detail}`)
    }
  }

  async connect(
    wsUrl: string,
    options?: { protocol?: TailBridgeProtocol; debug?: boolean },
  ): Promise<void> {
    if (!wsUrl) throw new Error("Tail WebSocket 地址为空")
    const controller = await this.ensureReady()
    if (this.isDisposed) return
    const protocolMode: TailBridgeProtocol = options?.protocol ?? "observability"
    const started = await controller.callAsyncJavaScript<boolean>(
      "return window.tailBridge.connect(wsUrl, protocolMode, debug);",
      { wsUrl, protocolMode, debug: options?.debug ?? true },
    )
    if (!started) {
      throw new Error("无法发起 WebSocket 连接")
    }
  }

  async disconnect(): Promise<void> {
    if (!this.controller || this.isDisposed) return
    try {
      await this.controller.callAsyncJavaScript<boolean>(
        "return window.tailBridge.disconnect();",
      )
    } catch {

    }
  }

  private resetController(): void {
    const prev = this.controller
    this.controller = null
    this.readyPromise = null
    if (prev) {
      try {
        prev.dispose()
      } catch {

      }
    }
  }

  dispose(): void {
    this.isDisposed = true
    this.handlers = {}
    this.resetController()
  }
}
