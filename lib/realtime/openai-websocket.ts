const WS_BASE_URL = "wss://api.openai.com/v1/realtime";

export class OpenAIWebSocket {
  private ws: WebSocket | null = null;

  onOpen: (() => void) | null = null;
  // biome-ignore lint/suspicious/noExplicitAny: exploring, no strict event types yet
  onMessage: ((event: any) => void) | null = null;
  onError: ((error: Event) => void) | null = null;
  onClose: (() => void) | null = null;

  connect(opts: { model: string; token: string }) {
    const url = `${WS_BASE_URL}?model=${encodeURIComponent(opts.model)}`;
    this.ws = new WebSocket(url, [
      "realtime",
      `openai-insecure-api-key.${opts.token}`,
      "openai-beta.realtime-v1",
    ]);

    this.ws.onopen = () => {
      console.log("[OpenAIWebSocket] connected");
      this.onOpen?.();
    };

    this.ws.onmessage = (messageEvent: MessageEvent) => {
      try {
        const data = JSON.parse(messageEvent.data as string);
        console.log("[OpenAIWebSocket] message:", data.type, data);
        this.onMessage?.(data);
      } catch {
        /* ignore non-JSON messages */
      }
    };

    this.ws.onerror = (errorEvent: Event) => {
      console.error("[OpenAIWebSocket] error:", errorEvent);
      this.onError?.(errorEvent);
    };

    this.ws.onclose = (closeEvent: CloseEvent) => {
      console.log(
        "[OpenAIWebSocket] closed:",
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
    console.log("[OpenAIWebSocket] send:", event.type, event);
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
