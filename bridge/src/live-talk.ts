// A conversation where Google's live model listens and talks by itself. Code still decides when the call ends, and keeps
// the words. The phone app has the same rules in LiveTalk.kt. It has no connections or timers, so tests can run it.
import { fromBase64, toBase64 } from "./sound.ts";

export type Said = { speaker: "Relay" | "Business"; words: string };
/** The call is over, or the live voice stopped working while these words had no answer yet. */
export type LiveEnd = { over: true; why: string } | { over: false; unanswered: string; why: string };

/** Relay's voice on the call. */
export interface Speaking {
  say(sound: Uint8Array): void;
  /** Relay's turn is complete, so nothing more belongs to this sentence. */
  endTurn(): void;
  /** True while the other person can still hear Relay. */
  playing(): boolean;
  stop(): void;
}

type GoogleMessage = {
  serverContent?: {
    inputTranscription?: { text?: string }; outputTranscription?: { text?: string };
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    interrupted?: boolean; turnComplete?: boolean; waitingForInput?: boolean;
  };
};

/** Twilio cuts every call after 10 minutes, so Relay has to say goodbye before. */
export const LONGEST_MS = 10 * 60_000 - 10_000;
export const PATIENCE_MS = 6_000;
export const QUIET_MS = 12_000;
const GOODBYE = /goodbye\W*$/i;
/** After Relay said goodbye. A "thanks, bye" doesn't keep the call going. */
const NOT_YET = /\b(?:wait|hold on|one more|actually|before you go)\b|\?/i;
/** Clear requests only. "I don't want onions" isn't one. */
const STOP = /\b(?:stop calling|hang up|(?:don't|do not) (?:ever )?call|leave me alone|remove me|take me off|wrong number|not interested)\b/i;

export class LiveTalk {
  #sound: Uint8Array[] = [];
  #size = 0;
  #theirs: string;
  #saved = true; // The server already has the words that agreed to notes.
  #after = ""; // They started to talk before Relay finished.
  #ours = "";
  #oursSince = -Infinity; // When Relay's newest turn began.
  #cut = false;
  #askedAt: number | null; // When Google should have started to answer. Null when nobody waits for it.
  #active: number; // The last time someone talked.
  #talks = false;
  #asked = false; // Relay already asked if they are still there.
  #lastWords = false; // The call ends after the next thing Relay says.
  #endBy: number;
  #ending = false;
  #nearlyOver = false;
  #done = false;

  constructor(private send: (message: object) => void, private speaking: Speaking, now: number, private began: number, agreed: string, private save: (line: Said) => void, private rate = 8_000) {
    this.#theirs = agreed;
    this.#askedAt = this.#active = now;
    this.#endBy = began + LONGEST_MS;
    this.#tell(`[They answered: "${agreed}". They agreed to notes. Now go on with the call.]`);
  }

  #tell(text: string) {
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
  }

  #finishSoon(now: number, why?: string) {
    this.#lastWords = true;
    this.#endBy = Math.min(this.#endBy, now + 12_000);
    if (why) this.#tell(why);
  }

  /** Call this several times a second. Null while the conversation goes on. */
  tick(now: number, problem: string | null = null): LiveEnd | null {
    if (problem) return this.#failed(problem);
    if (this.speaking.playing()) this.#active = now;
    if (now >= this.#endBy) return { over: true, why: now - this.began >= LONGEST_MS ? "10 minutes" : "time to end" };
    if (this.#ending && !this.speaking.playing() && now - this.#active >= 700) return { over: true, why: "goodbye" };
    if (now - (this.#askedAt ?? now) > PATIENCE_MS) return this.#failed("no answer from Google");
    if (!this.#nearlyOver && now - this.began > LONGEST_MS - 30_000) {
      this.#nearlyOver = true;
      this.#tell("[Time is almost up. Finish the call politely in one or two sentences.]");
    }
    if (!this.#ending && !this.#lastWords && now - this.#active > QUIET_MS) {
      this.#active = this.#askedAt = now;
      if (this.#asked) this.#finishSoon(now, "[Still nobody answers. Say that you can't hear anyone and hang up now.]");
      else this.#tell("[They have been quiet for a while. Ask once if they are still there.]");
      this.#asked = true;
    }
    return null;
  }

  /** The other person's sound, as 16-bit samples. Google takes phone sound as it is, at 8,000 a second. */
  listen(sound: Uint8Array) {
    this.#sound.push(sound);
    this.#size += sound.length;
    if (this.#size < this.rate * 0.08) return; // 40 milliseconds. Google wants pieces of 20 to 40.
    const all = new Uint8Array(this.#size);
    this.#sound.reduce((at, part) => { all.set(part, at); return at + part.length; }, 0);
    this.send({ realtimeInput: { audio: { mimeType: `audio/pcm;rate=${this.rate}`, data: toBase64(all) } } });
    this.#sound = [];
    this.#size = 0;
  }

  read(message: GoogleMessage, now: number) {
    const content = message.serverContent;
    if (!content) return;
    if (content.inputTranscription?.text) this.#heard(content.inputTranscription.text, now);
    if (content.interrupted) {
      this.#cut = true;
      this.speaking.stop();
    }
    for (const part of content.modelTurn?.parts ?? []) {
      const sound = fromBase64(part.inlineData?.data ?? "");
      if (sound.length <= 4) continue; // Sometimes Google starts with a tiny empty piece.
      this.#begin(now);
      this.#talks = true;
      this.#active = now;
      this.speaking.say(sound);
    }
    if (content.outputTranscription?.text) {
      this.#begin(now);
      this.#ours += content.outputTranscription.text;
    }
    if (content.waitingForInput) this.#askedAt = null;
    if (content.turnComplete) this.#finishTurn(now);
  }

  #begin(now: number) {
    if (!this.#talks && !this.#ours) this.#oursSince = now;
    this.#askedAt = null;
  }

  #heard(words: string, now: number) {
    this.#active = now;
    this.#asked = false;
    const early = now - this.#oursSince <= 1_000; // The words of one turn can come a little after Relay started to answer them.
    if (this.#ending && !this.#lastWords && NOT_YET.test(words)) {
      this.#ending = false;
      this.speaking.stop();
    }
    const answering = this.#talks || this.#ours !== "";
    // Google thinks Relay is done, but they can't have heard all of it.
    if (!answering && !early && this.speaking.playing() && !this.#ending) this.speaking.stop();
    if (answering && !early) this.#after += words;
    else {
      if (this.#saved) this.#theirs = "";
      this.#saved = false;
      this.#theirs += words;
      if (!answering && !early) this.#askedAt = now;
    }
    if (STOP.test(this.#theirs) || STOP.test(this.#after)) this.#finishSoon(now);
  }

  #finishTurn(now: number) {
    const words = this.#ours.trim();
    if (!this.#cut) this.speaking.endTurn();
    this.#keep();
    if (words && !this.#cut && (this.#lastWords || GOODBYE.test(words))) this.#ending = true;
    this.#cut = this.#talks = false;
    this.#askedAt = this.#theirs.trim() ? now : null;
  }

  /** Gives the words of this turn to the server, theirs first. */
  #keep() {
    if (!this.#saved && this.#theirs.trim()) this.save({ speaker: "Business", words: this.#theirs.trim() });
    if (this.#ours.trim()) this.save({ speaker: "Relay", words: this.#ours.trim() });
    this.#theirs = this.#after;
    this.#saved = false;
    this.#after = this.#ours = "";
  }

  /** Keeps the last words, also when they hung up in the middle of a sentence. */
  finish() {
    if (this.#done) return;
    this.#done = true;
    this.#keep();
    this.#keep();
  }

  #failed(why: string): LiveEnd {
    this.#done = true;
    if (this.#ours.trim()) this.#keep();
    return { over: false, unanswered: this.#theirs.trim(), why };
  }
}
