// A call that Relay hears and speaks on through a browser or the phone app, not through Twilio.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { firstWords, takeTurn } from "./ai.ts";
import { blockIfAsked } from "./blocked.ts";
import { addLines, clearYes, liveKey, NO_NOTES_GOODBYE } from "./live.ts";
import { chooseOwnVoice } from "./own-voice.ts";
import { agreedToNotes, hasSensitiveNumber, heardWords, isOwner, linesOf, MAX_TURNS, saidGoodbye, UserError } from "./rules.ts";
import { aiKeys, env, googleEmail, must } from "./server.ts";
import { startCall } from "./twilio-call.ts";
import { COPIED_VOICE_RULE } from "./voices.ts";

/** The most times Relay speaks in a call that the live voice was part of. Every call also ends after 10 minutes. */
export const MAX_LIVE_TURNS = 60;

/** Being tested. Relay's owner pays Google for the live voice, so only the owner's accounts can use it. */
export async function mayUseLive(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.auth.admin.getUserById(userId);
  return !!data.user && isOwner(googleEmail(data.user), env("REAL_CALLER_EMAILS"));
}

/** A key for one conversation with Google's live voice. `speaker` is a voice the user just chose, before it is saved. */
export async function liveToken(db: SupabaseClient, call: Record<string, any>, speaker?: unknown): Promise<string> {
  const { voice } = must(await db.from("profiles").select("voice").eq("user_id", call.user_id).single())!;
  return await liveKey(env("GEMINI_API_KEY"), call as Parameters<typeof liveKey>[1], typeof speaker === "string" && speaker ? speaker : voice);
}

/** Saves what both sides said with the live voice. */
export async function saveLines(db: SupabaseClient, call: Record<string, any>, lines: unknown) {
  const { transcript, finished } = addLines(call.transcript, lines);
  for (const line of lines as { speaker?: unknown; words?: unknown }[]) if (line?.speaker !== "Relay") await blockIfAsked(db, call, heardWords(line?.words));
  must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
  return { transcript, finished, words: finished ? NO_NOTES_GOODBYE : "" };
}

/** Stops unless this call is going on now, and Twilio didn't make it. */
export function mustBeLive(call: Record<string, any>) {
  if (call.status !== "calling" || call.phone_call_id || !call.transcript) {
    throw new UserError("This call isn't going on anymore. Reload the page.", 409);
  }
}

/** Starts a call that a browser or the phone app talks on. Returns Relay's first words. */
export async function startTalkedCall(db: SupabaseClient, call: Record<string, any>, mode: "practice" | "real") {
  // The user's phone makes real calls here with its own voice, so the copy is only for practice.
  if (mode === "practice") await chooseOwnVoice(db, call);
  await startCall(db, call, mode);
  const transcript = `Relay: ${firstWords(call as Parameters<typeof firstWords>[0])}`;
  const { error } = await db.from("calls").update({ transcript, error: null }).eq("call_id", call.call_id);
  if (error) {
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The call couldn't start. Your credit was returned." }));
    throw new Error(error.message);
  }
  return transcript;
}

/** Saves what the other person said and returns the transcript, and Relay's next words. The words can hold more than the transcript. */
export async function sayOnCall(db: SupabaseClient, call: Record<string, any>, words: unknown, live = false, usual = MAX_TURNS) {
  // The live voice failed after these words were saved, so Relay answers them in the usual way.
  const lines = (call.transcript as string).split("\n");
  if (agreedToNotes(call.transcript) && lines.at(-1) === `Business: ${heardWords(words)}`) call = { ...call, transcript: lines.slice(0, -1).join("\n") };
  const said = linesOf(call.transcript, "Relay");
  // The live voice talks in short turns, so a call that goes on without it can have more of them.
  const most = live && agreedToNotes(call.transcript) ? MAX_LIVE_TURNS : usual;
  if (said.length >= most || saidGoodbye(said[said.length - 1])) return { transcript: call.transcript as string, words: said[said.length - 1].slice("Relay: ".length), finished: true };
  let heard = heardWords(words);
  if (!heard) throw new UserError("Relay didn't hear anything. Try again.");
  await blockIfAsked(db, call, heard);
  if (hasSensitiveNumber(heard)) {
    if (call.mode === "practice") throw new UserError("Leave out card and Social Security numbers, even in practice.");
    heard = heard.replace(/\d/g, "x"); // A real call has to go on, so only the digits are left out.
  }
  // Code can see a clear yes at once. Then the live voice answers, instead of the AI here.
  if (live && !linesOf(call.transcript, "Business").length && clearYes(heard)) {
    const transcript = `${call.transcript}\nBusiness: ${heard}`;
    must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
    return { transcript, words: "", finished: false };
  }
  const answer = await takeTurn(aiKeys(), {
    opening_line: call.opening_line, instructions: call.own_voice ? `${call.instructions}\n\n${COPIED_VOICE_RULE}` : call.instructions, transcript: call.transcript, phone_number: call.phone_number, purpose: call.purpose, stated_state: call.stated_state,
  }, heard, said.length >= most - 1);
  const { finished } = answer;
  let { transcript, words: next } = answer;
  // The AI heard a yes. The live voice answers here too, so the voice changes only once.
  if (live && !finished && !agreedToNotes(call.transcript) && agreedToNotes(transcript)) [transcript, next] = [`${call.transcript}\nBusiness: ${heard}`, ""];
  must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
  return { transcript, words: next, finished };
}
