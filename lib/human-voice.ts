import { findVoice, MODEL, VOICE_FILES, VOICES } from "@/lib/voices";

// A human-sounding voice that this browser makes itself, with Phonon (https://github.com/gradium-ai/xn-ptts). Its program
// comes from Relay (public/phonon). Its files come from Hugging Face once, about 65 MB, and the browser keeps them.
type Engine = {
  sampleRate: number;
  stream: (words: string, options: { voice: string; signal: AbortSignal }) => AsyncIterable<Float32Array<ArrayBuffer>>;
};
type Progress = { file: string; loaded: number; total?: number; cached?: boolean };

const BUFFER = 0.16; // Seconds of sound to have ready before it starts, so a busy computer leaves no gaps.
let engine: Promise<Engine> | undefined;
let chosen: string | null = null;

/** The voice from the user's account, or null for the usual one. */
export function setHumanVoice(name: string | null) { chosen = findVoice(name)?.name ?? null; }
export const hasHumanVoice = () => chosen !== null;

/** Gets the voice ready. The first time it downloads it. */
export function loadHumanVoice(onProgress?: (percent: number) => void): Promise<Engine> {
  engine ??= (async () => {
    const program: string = "/phonon/index.js";
    const { PhononTTS } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ program);
    return PhononTTS.load({
      lang: "en",
      model: {
        weights: { q8: `${MODEL}/model.q8.gguf` }, tokenizer: `${MODEL}/tokenizer.json`, config: `${MODEL}/config.json`,
        voices: Object.fromEntries(VOICES.map((voice) => [voice.name, `${VOICE_FILES}/voices/${voice.file}.safetensors`])),
        defaultVoice: chosen ?? VOICES[0].name,
      },
      onProgress: ({ file, loaded, total }: Progress) => { if (total && String(file).includes("gguf")) onProgress?.(Math.round((loaded / total) * 100)); },
    }) as Promise<Engine>;
  })();
  engine.catch(() => { engine = undefined; }); // So it can be tried again.
  return engine;
}

/** The other person on a practice call sounds different from Relay. */
function voiceFor(speaker: "Relay" | "Business") {
  if (speaker === "Relay") return chosen!;
  return findVoice(chosen)!.woman ? "Easton" : "Zoey";
}

/** Says the words. Returns a function that stops them. It fails before onStart, so another voice can still say them. */
export async function sayHuman(player: AudioContext, speaker: "Relay" | "Business", words: string, waitMs: number, stopped: () => boolean, onStart: () => void, onDone: () => void) {
  const late = new Promise<never>((_, fail) => setTimeout(() => fail(new Error("too slow")), waitMs));
  const voice = await Promise.race([loadHumanVoice(), late]);
  const stop = new AbortController();
  const playing = new Set<AudioBufferSourceNode>();
  const waiting: Float32Array<ArrayBuffer>[] = [];
  let end = 0;
  let made = false;
  const finish = () => { if (made && !playing.size && !stop.signal.aborted) onDone(); };
  const play = () => {
    for (const part of waiting.splice(0)) {
      const buffer = player.createBuffer(1, part.length, voice.sampleRate);
      buffer.copyToChannel(part, 0);
      const sound = new AudioBufferSourceNode(player, { buffer });
      sound.connect(player.destination);
      sound.onended = () => { playing.delete(sound); finish(); };
      playing.add(sound);
      end = Math.max(end, player.currentTime + 0.02);
      sound.start(end);
      end += buffer.duration;
    }
  };
  const parts = voice.stream(words, { voice: voiceFor(speaker), signal: stop.signal })[Symbol.asyncIterator]();
  const first = await Promise.race([parts.next(), late]).catch((problem) => { stop.abort(); throw problem; });
  if (first.done) throw new Error("no sound");
  if (stopped()) { stop.abort(); return () => {}; }
  waiting.push(first.value);
  onStart();
  void (async () => {
    try {
      let ready = first.value.length;
      for (let part = await parts.next(); !part.done; part = await parts.next()) {
        waiting.push(part.value);
        ready += part.value.length;
        if (ready >= BUFFER * voice.sampleRate) play();
      }
    } catch { /* What was made is still said. */ }
    if (stop.signal.aborted) return;
    play();
    made = true;
    finish();
  })();
  return () => {
    stop.abort();
    for (const sound of playing) { sound.onended = null; sound.stop(); }
    playing.clear();
  };
}
