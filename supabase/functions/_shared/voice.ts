// Natural voices from Google Gemini (https://aistudio.google.com/docs/speech-generation).
import { UserError } from "./rules.ts";
import type { Line } from "./transcript.ts";

const VOICES = { Relay: "Kore", Business: "Puck" };

/** Sound as text, for a reply to the browser. */
export function toBase64(sound: ArrayBuffer): string {
  const bytes = new Uint8Array(sound);
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

/** Turns one line of a call into sound: a WAV file, written as base64 text. */
export async function voiceOf(key: string | undefined, line: Line, fetcher: typeof fetch = fetch, voice = VOICES[line.speaker]): Promise<string> {
  if (!key) throw new UserError("Natural voices aren't set up on this site.", 503);
  const response = await fetcher("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      model: "gemini-3.8-flash-lite-tts",
      store: false,
      input: [{
        type: "user_input",
        content: [{
          type: "text",
          text: line.words.replace(/[<>]/g, " ").slice(0, 1000), // Gemini reads <...> as a sound to make.
          annotations: [{ type: "speech_metadata", style: "warm, relaxed and natural, like a friendly phone call" }],
        }],
      }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice }] },
    }),
  });
  if (!response.ok) {
    console.error("Voice error", response.status, (await response.text()).slice(0, 500));
    throw new UserError("The natural voice isn't available right now.", 502);
  }
  type Part = { type?: string; data?: string };
  const { steps } = await response.json() as { steps?: { type?: string; content?: Part[] }[] };
  const audio = (steps ?? []).filter((step) => step.type === "model_output").flatMap((step) => step.content ?? [])
    .findLast((part) => part.type === "audio")?.data;
  if (!audio) throw new UserError("The natural voice isn't available right now.", 502);
  return audio;
}
