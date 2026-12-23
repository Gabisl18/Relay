// A copy of the user's own voice, made by ElevenLabs (https://elevenlabs.io/docs/api-reference).
import { UserError } from "./rules.ts";

const API = "https://api.elevenlabs.io/v1";
const BUSY = "The voice service isn't available right now. Try again later.";

/** The response, or null and ElevenLabs' name for the problem. */
async function ask(key: string | undefined, path: string, init: RequestInit, seconds: number, fetcher: typeof fetch): Promise<{ response: Response | null; code: string }> {
  if (!key) throw new UserError("Your own voice isn't set up on this site.", 503);
  const response = await fetcher(`${API}${path}`, { ...init, headers: { ...init.headers, "xi-api-key": key }, signal: AbortSignal.timeout(seconds * 1000) });
  if (response.ok) return { response, code: "" };
  const { detail } = await response.json().catch(() => ({}));
  const code = String(detail?.code ?? detail?.status ?? "");
  console.error("ElevenLabs error", response.status, code); // Not the message, because it can repeat what was sent.
  return { response: null, code };
}

/** The sound of some words, passed on while it is being made. */
export async function ownVoiceSound(key: string | undefined, voiceId: string, words: string, format: "mp3_22050_32" | "mp3_44100_64", fetcher: typeof fetch = fetch): Promise<Response> {
  const { response } = await ask(key, `/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=${format}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: words.slice(0, 1000), model_id: "eleven_v4_turbo" }),
  }, 5, fetcher);
  if (!response) throw new UserError(BUSY, 502);
  return response;
}

/** What someone says in a recording. */
export async function wordsIn(key: string | undefined, recording: Blob, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.set("model_id", "scribe_v3");
  form.set("file", recording, "recording");
  const { response } = await ask(key, "/speech-to-text", { method: "POST", body: form }, 60, fetcher);
  if (!response) throw new UserError(BUSY, 502);
  return String((await response.json()).text ?? "");
}

/** Makes the copy and returns its ID. */
export async function makeCopy(key: string | undefined, name: string, recording: Blob, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.set("name", name);
  form.set("files", recording, "recording");
  form.set("remove_background_noise", "true");
  const { response, code } = await ask(key, "/voices/add", { method: "POST", body: form }, 60, fetcher);
  if (!response) throw new UserError(/limit/.test(code) ? "Relay has no room for another voice right now." : BUSY, 502);
  const made = await response.json();
  if (!made.voice_id) throw new UserError(BUSY, 502);
  // ElevenLabs thinks that this voice belongs to someone it protects.
  if (made.requires_verification || made.library_voice_match) {
    await deleteCopy(key, made.voice_id, fetcher);
    throw new UserError("ElevenLabs couldn't confirm that this voice is yours, so no copy was made.", 403);
  }
  return made.voice_id;
}

/** Deletes the copy. One that is already gone counts as deleted. */
export async function deleteCopy(key: string | undefined, voiceId: string, fetcher: typeof fetch = fetch): Promise<void> {
  const { response, code } = await ask(key, `/voices/${encodeURIComponent(voiceId)}`, { method: "DELETE" }, 20, fetcher);
  if (!response && !/not_(?:found|exist)/.test(code)) throw new UserError("Your voice couldn't be deleted right now. Try again later.", 502);
}
