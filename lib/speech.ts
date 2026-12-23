import { hasHumanVoice, loadHumanVoice, sayHuman } from "@/lib/human-voice";
import { IN_APP } from "@/lib/store-app";
import { callFunction } from "@/lib/supabase";
import { pickVoices, type Line } from "@/lib/transcript";

// Relay speaks with the voice the user chose, made in this browser. Without one, or while it isn't ready, natural voices made on
// the server speak. If those fail, the browser's own voices take over, or the phone's in the apps.
const WAIT_MS = 9000;
const HUMAN_WAIT_MS = 4000;
const hasBrowserVoice = () => "speechSynthesis" in window;
export const canSpeak = () => IN_APP || "AudioContext" in window || hasBrowserVoice();

let natural = true; // Turns false after a failure, so the rest of the visit doesn't wait for it again.
let player: AudioContext | undefined;
let sound: AudioBufferSourceNode | undefined;
let stopHuman: (() => void) | undefined;
let phoneTalks = false;
let current = 0; // Anything that belongs to an older line is ignored.
const clips = new Map<string, Promise<AudioBuffer>>();

/** Call this right after a click: browsers only allow sound that a click started. */
export function wakeVoice() {
  if (hasBrowserVoice()) window.speechSynthesis.getVoices(); // Some browsers load their voices only after the first request.
  if (!("AudioContext" in window)) return void (natural = false);
  if (hasHumanVoice()) loadHumanVoice().catch(() => {});
  player ??= new AudioContext();
  void player.resume();
}

export function stopSpeaking() {
  current++;
  stopHuman?.();
  stopHuman = undefined;
  if (sound) { sound.onended = null; sound.stop(); sound = undefined; }
  if (hasBrowserVoice()) window.speechSynthesis.cancel();
  if (phoneTalks) void import("@capacitor-community/text-to-speech").then(({ TextToSpeech }) => TextToSpeech.stop()).catch(() => {});
  phoneTalks = false;
}

/** Gets the sound of one line. Asking early for the next line avoids a pause. */
export function prepareLine(callId: string, index: number): Promise<AudioBuffer> {
  const key = `${callId}/${index}`;
  let clip = clips.get(key);
  if (!clip) {
    clip = callFunction<{ audio: string }>("speak", { callId, line: index })
      .then(({ audio }) => player!.decodeAudioData(Uint8Array.from(atob(audio), (letter) => letter.charCodeAt(0)).buffer));
    clip.catch(() => clips.delete(key));
    clips.set(key, clip);
  }
  return clip;
}

type Speech = { callId: string; index?: number; line: Line; next?: boolean; onStart?: () => void; onDone: () => void; onError: () => void };

/** Says one line of a call. Set next when another line follows. Without an index the line isn't saved, so only the browser can say it. */
export async function speakLine({ callId, index, line, next, onStart, onDone, onError }: Speech) {
  stopSpeaking();
  const mine = current;
  if (hasHumanVoice() && player) {
    try {
      await Promise.race([player.resume(), new Promise((go) => setTimeout(go, 500))]);
      if (player.state !== "running") throw new Error("sound is blocked");
      const stop = await sayHuman(player, line.speaker, line.words, HUMAN_WAIT_MS, () => mine !== current, () => onStart?.(), () => { if (mine === current) onDone(); });
      if (mine === current) stopHuman = stop; else stop();
      return;
    } catch {
      if (mine !== current) return;
    }
  }
  if (natural && player && index !== undefined) {
    try {
      const late = new Promise<never>((_, fail) => setTimeout(() => fail(new Error("too slow")), WAIT_MS));
      const clip = await Promise.race([prepareLine(callId, index), late]);
      await Promise.race([player.resume(), new Promise((go) => setTimeout(go, 500))]);
      if (mine !== current) return;
      if (player.state !== "running") throw new Error("sound is blocked");
      if (next) prepareLine(callId, index + 1).catch(() => {});
      sound = new AudioBufferSourceNode(player, { buffer: clip });
      sound.connect(player.destination);
      sound.onended = () => { sound = undefined; if (mine === current) onDone(); };
      sound.start();
      return onStart?.();
    } catch {
      if (mine !== current) return;
      natural = false;
    }
  }
  if (!IN_APP && !hasBrowserVoice()) return onError();
  onStart?.();
  if (IN_APP) phoneVoice(line, onDone, onError); else browserVoice(line, onDone, onError);
}

/** Says something from the chat. Those words aren't a line of a call, so the server can't make their sound. */
export const say = (words: string, onDone: () => void) => void speakLine({ callId: "", line: { speaker: "Relay", words }, onDone, onError: onDone });

/** Android's pages have no voices of their own, so the apps use the phone's. */
function phoneVoice({ speaker, words }: Line, onDone: () => void, onError: () => void) {
  const mine = current;
  phoneTalks = true;
  import("@capacitor-community/text-to-speech")
    .then(({ TextToSpeech }) => (mine === current ? TextToSpeech.speak({ text: words, lang: "en-US", pitch: speaker === "Business" ? 0.7 : 1, category: "playback" }) : undefined))
    .then(() => { if (mine === current) { phoneTalks = false; onDone(); } }, () => { if (mine === current) { phoneTalks = false; onError(); } });
}

function browserVoice({ speaker, words }: Line, onDone: () => void, onError: () => void) {
  const voices = pickVoices(window.speechSynthesis.getVoices());
  const speech = new SpeechSynthesisUtterance(words);
  speech.lang = "en-US";
  if (voices[speaker]) speech.voice = voices[speaker];
  // With only one voice, a lower pitch still tells the two people apart.
  if (speaker === "Business" && voices.Business === voices.Relay) speech.pitch = 0.6;
  speech.onend = onDone;
  speech.onerror = onError;
  window.speechSynthesis.speak(speech);
}

// TypeScript doesn't know the browser's speech recognition yet, so these are the parts Relay uses.
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export const HEARD_NOTHING = "Relay didn't hear anything. Choose Speak to try again, or type.";
const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser blocked the microphone. Allow it for this site, or type what you'd say.",
  "service-not-allowed": "Your browser can't turn speech into text here. Type what you'd say.",
  "audio-capture": "No microphone was found. Type what you'd say.",
  "no-speech": HEARD_NOTHING,
  network: "Your browser couldn't turn your speech into text. Try again, or type.",
};

export function canListen(): boolean {
  return IN_APP || "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
}

type Listening = {
  onWords: (soFar: string) => void;
  onEnd: (words: string, problem: string | null) => void;
  /** How long someone may be silent before they are done, in milliseconds. Without it, the browser decides. */
  pause?: number;
};
const NOTHING_MS = 10_000;

/** Notices that someone is done, or never started. */
function silence(pause: number, done: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (time: number) => { clearTimeout(timer); timer = setTimeout(done, time); };
  return { start: () => wait(NOTHING_MS), heard: () => wait(pause), stop: () => clearTimeout(timer) };
}

/** Listens for one answer. Returns a function that stops listening without an answer. */
export function listen({ onWords, onEnd, pause }: Listening) {
  if (IN_APP) return listenOnPhone({ onWords, onEnd, pause });
  const browser = window as unknown as Record<string, new () => Recognition>;
  const recognition = new (browser.SpeechRecognition ?? browser.webkitSpeechRecognition)();
  let words = "";
  let problem: string | null = null;
  let stopped = false;
  recognition.lang = "en-US";
  recognition.interimResults = true;
  const quiet = pause ? silence(pause, () => recognition.stop()) : null;
  recognition.continuous = !!pause && !/Android|iPhone|iPad/.test(navigator.userAgent); // Phones' browsers repeat words with it.
  recognition.onstart = () => quiet?.start();
  recognition.onresult = (event) => {
    words = Array.from(event.results, (result) => result[0].transcript).join(" ").replace(/\s+/g, " ").trim();
    quiet?.heard();
    if (!stopped) onWords(words);
  };
  recognition.onerror = (event) => { problem = PROBLEMS[event.error] ?? PROBLEMS.network; };
  recognition.onend = () => { quiet?.stop(); if (!stopped) onEnd(words, problem); };
  recognition.start();
  return () => { stopped = true; quiet?.stop(); recognition.abort(); };
}

const NO_MICROPHONE = "Relay can't use the microphone. Allow it for Relay in your phone's settings, or type.";
const NO_LISTENING = "This phone can't turn speech into text for Relay. Type instead.";

/** The same with the phone's own listening. An iPhone never says that someone is done, and Android doesn't say that it heard nothing. */
function listenOnPhone({ onWords, onEnd, pause = 1200 }: Listening) {
  let words = "";
  let over = false;
  const listeners: { remove: () => Promise<void> }[] = [];
  let hangUp = () => {};
  const quiet = silence(pause, () => finish(HEARD_NOTHING));
  function close() {
    over = true;
    quiet.stop();
    for (const listener of listeners.splice(0)) void listener.remove();
    hangUp();
  }
  function finish(problem: string) {
    if (over) return;
    close();
    onEnd(words, words ? null : problem);
  }
  void (async () => {
    const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
    if (!(await SpeechRecognition.available()).available) return finish(NO_LISTENING);
    if ((await SpeechRecognition.requestPermissions()).speechRecognition !== "granted") return finish(NO_MICROPHONE);
    if (over) return;
    listeners.push(
      await SpeechRecognition.addListener("partialResults", ({ matches }) => {
        if (over || !matches?.[0]) return;
        words = matches[0].trim();
        quiet.heard();
        onWords(words);
      }),
      // Android sends its best reading just after it stops.
      await SpeechRecognition.addListener("listeningState", ({ status }) => { if (status === "stopped") setTimeout(() => finish(HEARD_NOTHING), 700); }),
    );
    if (over) return close();
    hangUp = () => { SpeechRecognition.stop().catch(() => {}); }; // Android never answers this one, so nothing may wait for it.
    quiet.start();
    await SpeechRecognition.start({ language: "en-US", maxResults: 1, partialResults: true, popup: false });
  })().catch(() => finish(PROBLEMS.network));
  return close;
}
