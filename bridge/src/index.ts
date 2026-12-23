// The sound bridge: carries the sound of one website call between Twilio and Google's live voice.
// It has no passwords. Relay's server gives it a key for one conversation, after checking the call's secret.
import { DurableObject } from "cloudflare:workers";
import { Google } from "./google.ts";
import { LiveTalk, type LiveEnd } from "./live-talk.ts";
import { PhoneVoice } from "./phone-voice.ts";
import { askRelay, Notes, Refused } from "./relay.ts";
import { fromBase64, fromPhone } from "./sound.ts";

interface Env {
  CALLS: DurableObjectNamespace<Call>;
  RELAY_URL: string;
  GOOGLE_URL: string;
}

/** What call-turn learns after the bridge is done: hang up, say the last line again and hang up, or go on the older way. */
type Result = { next: "hang up" | "last words" } | { next: "go on"; unanswered: string };

const UNUSED_MS = 100_000; // Google closes a quiet connection after 2 minutes.

export default {
  fetch(request: Request, env: Env) {
    const callId = new URL(request.url).pathname.match(/^\/call\/([0-9a-f-]{36})(?:\/(?:prepare|result))?$/)?.[1];
    if (!callId) return new Response("Not found", { status: 404 });
    return env.CALLS.get(env.CALLS.idFromName(callId)).fetch(request);
  },
};

/** One call. Cloudflare runs exactly one of these for each call ID, so nothing is shared between calls. */
export class Call extends DurableObject<Env> {
  #key = "";
  #google: Promise<Google> | null = null;
  #phone: WebSocket | null = null;
  #result: Result | null = null;
  #began = 0; // When the call started.

  async fetch(request: Request): Promise<Response> {
    const [, , callId, action] = new URL(request.url).pathname.split("/");
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket" && !action) {
      if (this.#phone || this.#result) return new Response("This call is already connected.", { status: 409 });
      const [theirs, ours] = Object.values(new WebSocketPair());
      ours.accept();
      this.#phone = ours;
      this.#listen(ours, callId);
      return new Response(null, { status: 101, webSocket: theirs });
    }
    if (request.method !== "POST" || !action) return new Response("Not found", { status: 404 });
    const { key } = await request.json<{ key?: unknown }>().catch(() => ({ key: "" }));
    if (typeof key !== "string" || !key) return new Response("Not allowed", { status: 403 });
    if (action === "result") return key === this.#key && this.#result ? Response.json(this.#result) : new Response("Not allowed", { status: 403 });
    try {
      await this.#connect(callId, key);
      return Response.json({ ready: true });
    } catch (error) {
      console.error("Not ready:", error instanceof Error ? error.message : "unknown");
      return Response.json({ ready: false }, { status: 502 });
    }
  }

  /** Connects to Google while Relay still says its opening, so nobody waits later. No sound is sent yet. */
  async #connect(callId: string, key: string): Promise<Google> {
    if (this.#google) {
      if (key !== this.#key) throw new Refused("Another secret was used.", 403);
      const google = await this.#google;
      if (!google.problem || this.#result) return google; // One that waited too long is replaced.
    }
    const connecting = (async () => {
      const { token, seconds } = await askRelay(this.env.RELAY_URL, callId, key)("start"); // The server refuses a wrong secret.
      this.#began = Date.now() - Number(seconds) * 1_000;
      const google = await new Google().connect(this.env.GOOGLE_URL, token);
      setTimeout(() => { if (!this.#phone) google.close(); }, UNUSED_MS);
      return google;
    })();
    this.#key = key;
    this.#google = connecting;
    // A failed try is forgotten, so a wrong secret can't block the right one.
    connecting.catch(() => { if (this.#google === connecting) [this.#google, this.#key] = [null, ""]; });
    return connecting;
  }

  #listen(phone: WebSocket, callId: string) {
    let start: ((message: any) => void) | null = (message) => { void this.#talk(phone, callId, message).catch((error) => {
      console.error("The bridge stopped:", error instanceof Error ? error.message : "unknown");
      hangUp(phone);
    }); };
    const timer = setTimeout(() => { if (start) hangUp(phone); }, 5_000);
    phone.addEventListener("message", ({ data }) => {
      const message = JSON.parse(String(data));
      if (message.event !== "start" || !start) return;
      clearTimeout(timer);
      start(message);
      start = null;
    });
    phone.addEventListener("close", () => {
      clearTimeout(timer);
      if (start) this.#phone = null; // A stranger who said nothing can't block the call.
    });
  }

  async #talk(phone: WebSocket, callId: string, { streamSid, start }: any) {
    const { key = "", heard = "" } = start?.customParameters ?? {};
    const early: Uint8Array[] = []; // What they say before Google is ready.
    let talk: LiveTalk | null = null;
    let voice: PhoneVoice | null = null;
    let gone = false;
    let finish: (result: Result) => void = () => {};
    const finished = new Promise<Result>((done) => { finish = done; });
    phone.addEventListener("close", () => { gone = true; finish({ next: "go on", unanswered: "" }); }); // They hung up, or the connection broke.
    phone.addEventListener("message", ({ data }) => {
      const message = JSON.parse(String(data));
      if (message.event === "media") {
        const sound = fromPhone(fromBase64(message.media.payload));
        if (talk) talk.listen(sound);
        else if (early.push(sound) > 150) early.shift(); // 3 seconds.
      }
      if (message.event === "mark") voice?.marked(message.mark?.name);
      if (message.event === "stop") { gone = true; finish({ next: "go on", unanswered: "" }); }
    });

    let google: Google;
    try {
      google = await this.#connect(callId, key);
      if (google.problem) throw new Error(google.problem);
    } catch (error) {
      console.error("No live voice:", error instanceof Error ? error.message : "unknown");
      if (error instanceof Refused && error.status === 403) this.#phone = null; // Not Twilio, so it can't block the call.
      else [this.#key, this.#result] = [key, { next: "go on", unanswered: heard }];
      return hangUp(phone);
    }
    if (gone) return google.close();

    const notes = new Notes(askRelay(this.env.RELAY_URL, callId, key), () => finish({ next: "last words" }));
    voice = new PhoneVoice((message) => { if (!gone) phone.send(JSON.stringify({ ...message, streamSid })); });
    const live = new LiveTalk((message) => google.send(message), voice, Date.now(), this.#began, heard, (line) => notes.add(line));
    google.onMessage = (message) => live.read(message, Date.now());
    for (const sound of early) live.listen(sound);
    talk = live;
    const timer = setInterval(() => {
      const end: LiveEnd | null = live.tick(Date.now(), google.problem);
      if (!end) return;
      clearInterval(timer);
      console.log("The live voice ended:", end.why);
      finish(end.over ? { next: "hang up" } : { next: "go on", unanswered: end.unanswered });
    }, 100);

    const result = await finished;
    clearInterval(timer);
    google.onMessage = () => {};
    google.close();
    if (result.next !== "go on") voice.stop();
    if (result.next !== "last words") live.finish(); // After a "last words" the server has erased the call.
    await notes.done();
    this.#result ??= result; // Twilio asks call-turn what to do next as soon as this connection closes.
    if (!gone) hangUp(phone);
  }
}

/** Ends the sound connection, not the call. Twilio then follows the next instruction. */
function hangUp(phone: WebSocket) {
  try { phone.close(1000); } catch { /* It was already closed. */ }
}
