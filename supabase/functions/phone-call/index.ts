// The Android app uses this while the user's own phone makes a call. The app has no Relay login.
// It has a key that works for one call, made after the user pressed the call button on the website.
import { addLines, googleVoice, liveKey, NO_NOTES_GOODBYE, openingSentences } from "../_shared/live.ts";
import { agreedToNotes, DAILY_VOICE_LIMIT, isOwner, linesOf, numberToCall, UserError } from "../_shared/rules.ts";
import { endCall, env, googleEmail, must, serveApp } from "../_shared/server.ts";
import { mustBeLive, sayOnCall } from "../_shared/talking.ts";
import { voiceOf } from "../_shared/voice.ts";

// Why a call ended when nobody talked. The app sends the name, and the words are ours.
const ENDINGS = new Map([
  ["voicemail", "Voicemail answered, so Relay hung up without a message. If you know this person, ask them to save your number, because many phones send unknown callers to voicemail."],
  ["screening", "Their phone asked who was calling. Relay said it's an AI calling for you, but nobody picked up."],
  ["stopped", "They asked Relay to stop, so it apologized and hung up. Please don't call them again."],
]);
const lastWords = (transcript: string) => linesOf(transcript, "Relay").at(-1)!.slice("Relay: ".length);

serveApp(async ({ call, db, body }) => {
  mustBeLive(call);
  if (call.mode !== "real") throw new UserError("This call isn't a real call.", 409);

  if (body.action === "open") {
    if (call.transcript.includes("\n")) throw new UserError("This call has already started.", 409);
    const owner = must(await db.from("profiles").select("full_name, voice").eq("user_id", call.user_id).single());
    return {
      name: call.business_name, number: numberToCall(call.phone_number), intro: call.opening_line, words: lastWords(call.transcript),
      account: { id: call.user_id, name: owner!.full_name, voice: owner!.voice ?? "" }, // The app asks before a new account may use the phone.
    };
  }
  if (body.action === "say") {
    const { transcript, words, finished } = await sayOnCall(db, call, body.words, body.live === true);
    return { words, finished, agreed: agreedToNotes(transcript) };
  }
  if (body.action === "live" || body.action === "voice") {
    const { data } = await db.auth.admin.getUserById(call.user_id);
    // Being tested. Relay's owner pays Google for it, so only the owner's accounts can use it.
    if (!data.user || !isOwner(googleEmail(data.user), env("REAL_CALLER_EMAILS"))) throw new UserError("Your account can't use the live voice yet.", 403);
    const { voice } = must(await db.from("profiles").select("voice").eq("user_id", call.user_id).single())!;
    const chosen = typeof body.speaker === "string" && body.speaker ? body.speaker : voice;
    if (body.action === "live") return { token: await liveKey(env("GEMINI_API_KEY"), call as Parameters<typeof liveKey>[1], chosen) };
    if (!openingSentences(call as Parameters<typeof openingSentences>[0]).includes(String(body.words))) throw new UserError("That sentence isn't part of this call.");
    if (!must(await db.rpc("claim_voice", { p_user: call.user_id, p_limit: DAILY_VOICE_LIMIT }))) throw new UserError("You've used today's natural voices.", 429);
    return { audio: await voiceOf(env("GEMINI_API_KEY"), { speaker: "Relay", words: String(body.words) }, fetch, googleVoice(chosen)) };
  }
  if (body.action === "lines") {
    const { transcript, finished } = addLines(call.transcript, body.lines);
    must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
    return { finished, words: finished ? NO_NOTES_GOODBYE : "" };
  }
  if (body.action === "end") return { result: await endCall(db, call, ENDINGS.get(String(body.reason)) ?? "Nobody answered.") };
  throw new UserError("Choose open, say, live, voice, lines or end.");
});
