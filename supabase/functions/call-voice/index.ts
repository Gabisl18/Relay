// The sound of Relay's next words on a real call, in the copy of the user's own voice. Twilio asks for it.
// The words are locked into the address by call-turn, so nobody can use this to say anything else.
import { ownVoiceSound } from "../_shared/elevenlabs.ts";
import { copyOf, elevenKey } from "../_shared/own-voice.ts";
import { adminClient, env, must } from "../_shared/server.ts";
import { openWords } from "../_shared/twilio.ts";
import { voiceOf } from "../_shared/voice.ts";

Deno.serve(async (request) => {
  const query = new URL(request.url).searchParams;
  const callId = query.get("call") ?? "";
  const token = env("TWILIO_AUTH_TOKEN");
  const words = request.method === "GET" && token ? await openWords(token, callId, query.get("words") ?? "") : null;
  if (!words) return new Response("Not allowed", { status: 403 });
  try {
    const db = adminClient();
    const call = must(await db.from("calls").select("user_id, status, own_voice").eq("call_id", callId).maybeSingle());
    if (!call?.own_voice || call.status !== "calling") return new Response("This call isn't going on anymore.", { status: 410 });
    try {
      const voiceId = await copyOf(db, call.user_id);
      if (!voiceId) throw new Error("no voice");
      const sound = await ownVoiceSound(elevenKey(), voiceId, words, "mp3_22050_32");
      return new Response(sound.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
    } catch {
      // Nobody should hear silence, so Relay's usual voice says it.
      const wav = Uint8Array.from(atob(await voiceOf(env("GEMINI_API_KEY"), { speaker: "Relay", words })), (letter) => letter.charCodeAt(0));
      return new Response(wav, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
    }
  } catch (error) {
    console.error(error);
    return new Response("No sound", { status: 502 });
  }
});
