// The live voice in a practice call: this browser sends the microphone to Google and plays Relay's answers.
// It uses the same conversation rules as the sound bridge for phone calls. Our server makes the key, for one conversation.
import { LiveTalk, type LiveEnd, type Said, type Speaking } from "@/bridge/src/live-talk";
import { Notes } from "@/bridge/src/relay";
import { callFunction } from "@/lib/supabase";

const GOOGLE = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const RATE = 16_000; // The microphone. Google speaks at 24,000.

/** Runs beside the page, so a busy page doesn't cut the sound. */
const RECORDER = `registerProcessor("relay-recorder", class extends AudioWorkletProcessor {
  process([[sound]]) { if (sound) this.port.postMessage(sound.slice()); return true; }
});`;

export const canGoLive = () => "mediaDevices" in navigator && "AudioWorkletNode" in window && "WebSocket" in window;

class Voice implements Speaking {
  #context = new AudioContext({ sampleRate: 24_000 });
  #parts = new Set<AudioBufferSourceNode>();
  #until = 0;
  #half: number | null = null; // The first byte of a sample whose second byte comes in the next piece.

  say(piece: Uint8Array) {
    const bytes = this.#half === null ? piece : Uint8Array.of(this.#half, ...piece);
    this.#half = bytes.length % 2 ? bytes[bytes.length - 1] : null;
    const count = bytes.length >> 1;
    if (!count) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const buffer = this.#context.createBuffer(1, count, 24_000);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32_768;
    const part = this.#context.createBufferSource();
    part.buffer = buffer;
    part.connect(this.#context.destination);
    part.onended = () => this.#parts.delete(part);
    this.#until = Math.max(this.#until, this.#context.currentTime + 0.03);
    part.start(this.#until);
    this.#until += buffer.duration;
    this.#parts.add(part);
  }
  endTurn() { this.#half = null; }
  playing() { return this.#context.currentTime < this.#until; }
  stop() {
    for (const part of this.#parts) part.stop();
    this.#parts.clear();
    this.#until = 0;
    this.#half = null;
  }
  /** Without a speaker, some browsers never answer. */
  wake = () => Promise.race([this.#context.resume(), new Promise((_, fail) => setTimeout(() => fail(new Error("This browser can't play sound right now.")), 3_000))]);
  close() { if (this.#context.state !== "closed") { this.stop(); void this.#context.close(); } }
}

export type LiveCallbacks = {
  onLine: (line: Said) => void;
  onSpeaking: (relay: boolean) => void;
  /** The conversation is over, they objected to notes, or the older way has to answer these words. */
  onEnd: (end: "over" | "objected" | { unanswered: string }) => void;
};

/** Gets the microphone and Google ready. No sound is sent until `start`. */
export async function prepareLive(callId: string) {
  const voice = new Voice(); // Right after the click, so the browser lets it play.
  let problem: string | null = null;
  let talk: LiveTalk | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let notes: Notes | null = null;
  let socket: WebSocket | null = null;
  let stream: MediaStream | null = null;
  let ears: AudioContext | null = null;

  function close() {
    clearInterval(timer);
    problem ??= "closed";
    socket?.close();
    stream?.getTracks().forEach((track) => track.stop());
    if (ears?.state !== "closed") void ears?.close();
    ears = null;
    voice.close();
    talk = null;
  }

  try {
    await voice.wake();
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    ears = new AudioContext({ sampleRate: RATE });
    const recorder = URL.createObjectURL(new Blob([RECORDER], { type: "text/javascript" }));
    await ears.audioWorklet.addModule(recorder).finally(() => URL.revokeObjectURL(recorder));
    const node = new AudioWorkletNode(ears, "relay-recorder");
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (!talk) return; // Nothing is kept or sent before the conversation starts.
      const view = new DataView(new ArrayBuffer(data.length * 2));
      data.forEach((value, i) => view.setInt16(i * 2, Math.max(-1, Math.min(1, value)) * 32_767, true));
      talk.listen(new Uint8Array(view.buffer));
    };
    ears.createMediaStreamSource(stream).connect(node);

    const { token } = await callFunction<{ token: string }>("talk", { callId, action: "live" });
    const google = socket = new WebSocket(`${GOOGLE}?access_token=${encodeURIComponent(token)}`);
    google.binaryType = "arraybuffer";
    await new Promise<void>((done, fail) => {
      const wait = setTimeout(() => fail(new Error("Google wasn't ready in time.")), 8_000);
      google.onopen = () => google.send(JSON.stringify({ setup: { model: "models/gemini-live-1" } })); // Google takes all settings from the key.
      google.onclose = () => { problem ??= "Google ended it"; fail(new Error("Google ended the connection.")); };
      google.onmessage = ({ data }) => {
        const message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data as ArrayBuffer));
        if (!("setupComplete" in message)) return talk?.read(message, Date.now());
        clearTimeout(wait);
        done();
      };
    });
  } catch (error) {
    close();
    throw error;
  }

  return {
    /** Google closes a connection that waits for 2 minutes. */
    ready: () => problem === null,
    close,
    start(agreed: string, on: LiveCallbacks) {
      const finish = async (end: Parameters<LiveCallbacks["onEnd"]>[0]) => {
        if (!talk) return;
        const live = talk;
        if (end !== "objected") live.finish();
        close();
        await notes?.done();
        on.onEnd(end);
      };
      notes = new Notes((action, more) => callFunction("talk", { callId, action, ...more }), () => void finish("objected"));
      const now = Date.now();
      talk = new LiveTalk((message) => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); }, voice, now, now, agreed,
        (line) => { notes!.add(line); on.onLine(line); }, RATE);
      timer = setInterval(() => {
        const end: LiveEnd | null = talk?.tick(Date.now(), problem) ?? null;
        on.onSpeaking(voice.playing());
        if (end) void finish(end.over ? "over" : { unanswered: end.unanswered });
      }, 100);
    },
    /** The user ended the call. Keeps the last words. */
    async stop() {
      talk?.finish();
      close();
      await notes?.done();
    },
  };
}
export type LiveCall = Awaited<ReturnType<typeof prepareLive>>;
