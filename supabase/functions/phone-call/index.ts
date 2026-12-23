// The Android app uses this while the user's own phone makes a call. The app has no Relay login.
// It has a key that works for one call, made after the user pressed the call button on the website.
import { linesOf, numberToCall, UserError } from "../_shared/rules.ts";
import { endCall, must, serveApp } from "../_shared/server.ts";
import { mustBeLive, sayOnCall } from "../_shared/talking.ts";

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
    const { words, finished } = await sayOnCall(db, call, body.words);
    return { words, finished };
  }
  if (body.action === "end") return { result: await endCall(db, call, ENDINGS.get(String(body.reason)) ?? "Nobody answered.") };
  throw new UserError("Choose open, say or end.");
});
