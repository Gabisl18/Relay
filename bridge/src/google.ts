// The connection to Gemini Live. Our server makes a key for one conversation, with Relay's instructions locked into it.
export class Google {
  problem: string | null = null;
  ready = false;
  /** Set this once someone listens. Until then nothing is expected, because Google speaks only after we do. */
  onMessage: (message: any) => void = () => {};
  #socket: WebSocket | null = null;

  async connect(address: string, token: string): Promise<this> {
    const response = await fetch(address, { headers: { Upgrade: "websocket", Authorization: `Token ${token}` } });
    const socket = response.webSocket;
    if (!socket) throw new Error(`Google refused the connection (${response.status}).`);
    socket.binaryType = "arraybuffer";
    socket.accept();
    this.#socket = socket;
    socket.addEventListener("close", ({ code, reason }) => { this.problem ??= `Google ended it (${code} ${reason})`; });
    socket.addEventListener("error", () => { this.problem ??= "the connection to Google failed"; });
    await new Promise<void>((done, fail) => {
      const timer = setTimeout(() => fail(new Error("Google wasn't ready in time.")), 6_000);
      socket.addEventListener("close", () => fail(new Error(this.problem ?? "Google ended it.")));
      socket.addEventListener("message", ({ data }) => {
        const message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data as ArrayBuffer));
        if (!("setupComplete" in message)) return this.onMessage(message);
        clearTimeout(timer);
        this.ready = true;
        done();
      });
      socket.send(JSON.stringify({ setup: { model: "models/gemini-live-1" } })); // Google takes all settings from the key.
    }).catch((error) => { this.close(); throw error; });
    return this;
  }

  send(message: object) {
    if (this.problem) return;
    try {
      this.#socket?.send(JSON.stringify(message));
    } catch {
      this.problem = "the connection to Google failed";
    }
  }

  close() {
    this.problem ??= "closed";
    try { this.#socket?.close(1000); } catch { /* It was already closed. */ }
  }
}
