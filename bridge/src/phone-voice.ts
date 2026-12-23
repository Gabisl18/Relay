// Plays Relay's voice on the call through Twilio, and knows whether it is still playing.
import type { Speaking } from "./live-talk.ts";
import { PhoneSound, toBase64 } from "./sound.ts";

export class PhoneVoice implements Speaking {
  #sound = new PhoneSound();
  #sent = 0; // Marks that we sent. Twilio sends each one back when the sound before it has played.
  #heard = 0;
  #until = 0; // When all sound must be over, in case a mark gets lost.

  constructor(private send: (message: object) => void) {}

  say(sound: Uint8Array) { this.#play(this.#sound.add(sound)); }

  endTurn() {
    this.#play(this.#sound.end());
    this.#sound = new PhoneSound();
  }

  playing() { return this.#heard < this.#sent && Date.now() < this.#until + 1_500; }

  stop() {
    this.#sound = new PhoneSound();
    if (!this.playing()) return;
    this.send({ event: "clear" });
    this.#heard = this.#sent;
    this.#until = 0;
  }

  /** Twilio played everything up to this mark. After a "clear" it sends back all of them. */
  marked(name: string) { this.#heard = Math.max(this.#heard, Math.min(Number(name) || 0, this.#sent)); }

  #play(phone: Uint8Array) {
    if (!phone.length) return;
    this.#until = Math.max(this.#until, Date.now()) + phone.length / 8;
    this.send({ event: "media", media: { payload: toBase64(phone) } });
    this.send({ event: "mark", mark: { name: String(++this.#sent) } });
  }
}
