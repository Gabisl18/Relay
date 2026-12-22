import { pickVoices, type Line } from "@/lib/transcript";

export const canSpeak = () => "speechSynthesis" in window;
export const stopSpeaking = () => { if (canSpeak()) window.speechSynthesis.cancel(); };

/** Says one line with the browser's own voices. Each speaker has a different voice. */
export function speakLine({ speaker, words }: Line, onDone: () => void, onError: () => void) {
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
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Your browser blocked the microphone. Allow it for this site, or type what you'd say.",
  "service-not-allowed": "Your browser can't turn speech into text here. Type what you'd say.",
  "audio-capture": "No microphone was found. Type what you'd say.",
  "no-speech": "Relay didn't hear anything. Choose Speak to try again, or type.",
  network: "Your browser couldn't turn your speech into text. Try again, or type.",
};

export function canListen(): boolean {
  return "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
}

/** Listens for one answer. Returns a function that stops listening without an answer. */
export function listen({ onWords, onEnd }: { onWords: (soFar: string) => void; onEnd: (words: string, problem: string | null) => void }) {
  const browser = window as unknown as Record<string, new () => Recognition>;
  const recognition = new (browser.SpeechRecognition ?? browser.webkitSpeechRecognition)();
  let words = "";
  let problem: string | null = null;
  let stopped = false;
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    words = Array.from(event.results, (result) => result[0].transcript).join("").trim();
    if (!stopped) onWords(words);
  };
  recognition.onerror = (event) => { problem = PROBLEMS[event.error] ?? PROBLEMS.network; };
  recognition.onend = () => { if (!stopped) onEnd(words, problem); };
  recognition.start();
  return () => { stopped = true; recognition.abort(); };
}
