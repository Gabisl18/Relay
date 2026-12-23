// Reads one line of the user's own call aloud in a natural voice. It takes a line
// number, not words, so nobody can use it to read out other text.
import { ownVoiceSound } from "../_shared/elevenlabs.ts";
import { copyOf, elevenKey } from "../_shared/own-voice.ts";
import { DAILY_VOICE_LIMIT, UserError } from "../_shared/rules.ts";
import { env, must, ownCall, serveUser } from "../_shared/server.ts";
import { readTranscript } from "../_shared/transcript.ts";
import { toBase64, voiceOf } from "../_shared/voice.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);
  const line = readTranscript(call.transcript ?? "")[Number(body.line)];
  if (!line?.words) throw new UserError("That line doesn't exist.", 404);
  const allowed = must(await db.rpc("claim_voice", { p_user: user.id, p_limit: DAILY_VOICE_LIMIT }));
  if (!allowed) throw new UserError("You've used today's natural voices.", 429);
  const own = call.own_voice && line.speaker === "Relay" ? await copyOf(db, user.id) : null;
  if (own) {
    try {
      return { audio: toBase64(await (await ownVoiceSound(elevenKey(), own, line.words, "mp3_44100_64")).arrayBuffer()) };
    } catch { /* Then the usual voice says it. */ }
  }
  return { audio: await voiceOf(env("GEMINI_API_KEY"), line) };
});
