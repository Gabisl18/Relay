// A call that Relay hears and speaks on through a browser or the phone app, not through Twilio.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { takeTurn } from "./ai.ts";
import { hasSensitiveNumber, heardWords, linesOf, MAX_TURNS, saidGoodbye, UserError } from "./rules.ts";
import { aiKeys, must } from "./server.ts";

/** Stops unless this call is going on now, and Twilio didn't make it. */
export function mustBeLive(call: Record<string, any>) {
  if (call.status !== "calling" || call.phone_call_id || !call.transcript) {
    throw new UserError("This call isn't going on anymore. Reload the page.", 409);
  }
}

/** Saves what the other person said and returns the transcript, and Relay's next words. The words can hold more than the transcript. */
export async function sayOnCall(db: SupabaseClient, call: Record<string, any>, words: unknown) {
  const said = linesOf(call.transcript, "Relay");
  if (said.length >= MAX_TURNS || saidGoodbye(said[said.length - 1])) return { transcript: call.transcript as string, words: said[said.length - 1].slice("Relay: ".length), finished: true };
  let heard = heardWords(words);
  if (!heard) throw new UserError("Relay didn't hear anything. Try again.");
  if (hasSensitiveNumber(heard)) {
    if (call.mode === "practice") throw new UserError("Leave out card and Social Security numbers, even in practice.");
    heard = heard.replace(/\d/g, "x"); // A real call has to go on, so only the digits are left out.
  }
  const { transcript, words: next, finished } = await takeTurn(aiKeys(), {
    opening_line: call.opening_line, instructions: call.instructions, transcript: call.transcript, phone_number: call.phone_number, purpose: call.purpose, stated_state: call.stated_state,
  }, heard, said.length >= MAX_TURNS - 1);
  must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
  return { transcript, words: next, finished };
}
