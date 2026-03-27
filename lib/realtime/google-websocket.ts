const WS_BASE_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained";

export class GoogleWebSocket {
  private ws: WebSocket | null = null;

  onOpen: (() => void) | null = null;
  // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
  onMessage: ((event: any) => void) | null = null;
  onError: ((error: Event) => void) | null = null;
  onClose: (() => void) | null = null;

  // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
  connect(opts: { token: string; setup: any }) {
    const url = `${WS_BASE_URL}?access_token=${opts.token}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      const msg = { setup: opts.setup };
      console.log("[GoogleWebSocket] connected, sending setup", msg);
      console.log("[GoogleWebSocket] setup JSON:", JSON.stringify(msg));
      console.log("[GoogleWebSocket] url:", url);
      ws.send(JSON.stringify(msg));
    };

    ws.onmessage = async (messageEvent: MessageEvent) => {
      try {
        let jsonStr: string;
        if (messageEvent.data instanceof Blob) {
          jsonStr = await messageEvent.data.text();
        } else if (messageEvent.data instanceof ArrayBuffer) {
          jsonStr = new TextDecoder().decode(messageEvent.data);
        } else {
          jsonStr = messageEvent.data as string;
        }

        const data = JSON.parse(jsonStr);
        const keys = Object.keys(data).join(",");

        if (data.setupComplete !== undefined) {
          console.log("[GoogleWebSocket] setup complete", data);
          this.onOpen?.();
          return;
        }

        console.log("[GoogleWebSocket] message:", keys, data);
        this.onMessage?.(data);
      } catch (err) {
        console.warn("[GoogleWebSocket] failed to parse message:", err);
      }
    };

    ws.onerror = (errorEvent: Event) => {
      console.error("[GoogleWebSocket] error:", errorEvent);
      this.onError?.(errorEvent);
    };

    ws.onclose = (closeEvent: CloseEvent) => {
      console.log(
        "[GoogleWebSocket] closed:",
        closeEvent.code,
        closeEvent.reason
      );
      this.onClose?.();
      this.ws = null;
    };
  }

  // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
  send(event: any) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const keys = Object.keys(event).join(",");
    console.log("[GoogleWebSocket] send:", keys, event);
    this.ws.send(JSON.stringify(event));
  }

  close() {
    this.ws?.close(1000);
    this.ws = null;
  }

  get readyState() {
    return this.ws?.readyState ?? WebSocket.CLOSED;
  }
}
