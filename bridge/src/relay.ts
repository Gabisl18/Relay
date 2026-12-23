// Talks to Relay's own server about one call. The secret is made for this call and proves who is asking.
import type { Said } from "./live-talk.ts";

export type Ask = (action: string, more?: object) => Promise<Record<string, any>>;

export const askRelay = (address: string, callId: string, key: string): Ask => async (action, more = {}) => {
  const response = await fetch(`${address}/call-live`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(6_000),
    body: JSON.stringify({ ...more, callId, key, action }),
  });
  const reply = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok) throw new Refused(reply.error ?? `Relay's server answered ${response.status}.`, response.status);
  return reply;
};

export class Refused extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** Saves the words of the call in order, a few at a time. */
export class Notes {
  #waiting: Said[] = [];
  #busy: Promise<void> | null = null;

  /** `objected` runs when they said no to notes. The server has then erased everything they said. */
  constructor(private ask: Ask, private objected: () => void) {}

  add(line: Said) {
    this.#waiting.push(line);
    this.#busy ??= this.#send().finally(() => { this.#busy = null; });
  }

  async #send() {
    for (let tries = 0; this.#waiting.length;) {
      const lines = this.#waiting.slice(0, 20);
      try {
        const { finished } = await this.ask("lines", { lines });
        this.#waiting.splice(0, lines.length);
        tries = 0;
        if (finished) {
          this.#waiting = [];
          return this.objected();
        }
      } catch (error) {
        const refused = error instanceof Refused && error.status < 500;
        if (refused || ++tries >= 3) {
          console.error("Words weren't saved:", error instanceof Error ? error.message : "unknown"); // Never the words.
          this.#waiting = [];
          return;
        }
        await new Promise((done) => setTimeout(done, 300 * tries));
      }
    }
  }

  /** Waits until everything is saved, but not for long. */
  done(): Promise<unknown> {
    return Promise.race([this.#busy, new Promise((done) => setTimeout(done, 5_000))]);
  }
}
