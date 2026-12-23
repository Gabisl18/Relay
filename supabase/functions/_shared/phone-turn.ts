// Decides Relay's next step in a call through Twilio: say something, connect the live voice, or hang up.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { firstWords } from "./ai.ts";
import { hasBridge, liveResult } from "./bridge.ts";
import { isScreening, isVoicemail, VOICEMAIL_ANSWERED } from "./greeting.ts";
import { agreedToNotes, heardWords, linesOf, MAX_LONG_TURNS, MAX_TURNS, NOT_SAVED, saidGoodbye } from "./rules.ts";
import { must } from "./server.ts";
import { MAX_LIVE_TURNS, mayUseLive, sayOnCall } from "./talking.ts";

export type Step =
  | { do: "hang up" }
  | { do: "live"; heard: string; turn: number }
  /** `next` is the number of the next step, or null when Relay hangs up after these words. */
  | { do: "say"; words: string; next: number | null; interruptible: boolean; prepare?: boolean };

const wordsOf = (line = "") => line.slice(line.indexOf(": ") + 2);

/** The live voice is Google's, so a call in the user's own voice goes on without it. */
const mayGoLiveOn = async (db: SupabaseClient, call: Record<string, any>) => !call.own_voice && hasBridge() && await mayUseLive(db, call.user_id);

export async function nextStep(db: SupabaseClient, call: Record<string, any>, turn: number, live: string | null, spoken: unknown, long = false): Promise<Step> {
  const said = linesOf(call.transcript, "Relay");
  const last = wordsOf(said.at(-1));
  const usual = long ? MAX_LONG_TURNS : MAX_TURNS;
  const most = live ? MAX_LIVE_TURNS : usual;
  const say = (words: string, finished: boolean, interruptible = true): Step => ({ do: "say", words, next: finished ? null : said.length + 1, interruptible });
  const save = async (words: string) => must(await db.from("calls").update({ transcript: call.transcript ? `${call.transcript}\nRelay: ${words}` : `Relay: ${words}` }).eq("call_id", call.call_id).eq("status", "calling"));

  if (said.length === 0) {
    const words = firstWords(call as Parameters<typeof firstWords>[0]);
    await save(words);
    // The first sentence says it's an AI, so nothing may cut it off.
    return { ...say(words, false, false), prepare: await mayGoLiveOn(db, call) } as Step;
  }

  let heard = heardWords(spoken);
  const newest = (call.transcript as string).split("\n").at(-1)!;
  const unanswered = newest.startsWith("Business: ") ? wordsOf(newest) : "";
  // Twilio asked again about the step that connects the live voice.
  if (!live && unanswered && agreedToNotes(call.transcript) && !call.own_voice && hasBridge()) return { do: "live", heard: unanswered, turn: said.length };
  if (live === "ended") {
    const result = await liveResult(call.call_id);
    if (result.next === "hang up") return { do: "hang up" };
    if (result.next === "last words") return say(last, true);
    if (saidGoodbye(last) && !result.unanswered) return { do: "hang up" };
    heard = heardWords(result.unanswered) || unanswered;
    if (!heard) {
      const words = "Sorry, I missed that. Could you say it again?";
      await save(words);
      return say(words, false);
    }
  } else if (turn < said.length || saidGoodbye(last)) {
    // Twilio asked again about a step that is already saved, so repeat the answer.
    const over = said.length >= most || saidGoodbye(last);
    return { do: "say", words: last, next: over ? null : said.length, interruptible: said.length > 1 };
  }

  if (heard && !agreedToNotes(call.transcript)) {
    if (isVoicemail(heard)) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: VOICEMAIL_ANSWERED }));
      return { do: "hang up" };
    }
    if (isScreening(heard) && !linesOf(call.transcript, "Business").length) {
      // Their phone passes on what it hears, so Relay says again who it is.
      const words = firstWords(call as Parameters<typeof firstWords>[0]);
      must(await db.from("calls").update({ transcript: `${call.transcript}\nBusiness: ${NOT_SAVED}\nRelay: ${words}` }).eq("call_id", call.call_id).eq("status", "calling"));
      return say(words, false, false);
    }
  }
  if (heard) {
    const mayGoLive = !live && !agreedToNotes(call.transcript) && await mayGoLiveOn(db, call);
    const { words, finished } = await sayOnCall(db, call, heard, mayGoLive || !!live, usual);
    if (!words) return { do: "live", heard, turn: said.length };
    return say(words, finished || said.length >= most - 1);
  }
  const quiet = said.length >= most - 1 || last.endsWith("Are you still there?");
  const words = quiet ? "I can't hear anyone, so I'll hang up now. Goodbye." : "Sorry, I didn't hear you. Are you still there?";
  await save(words);
  return say(words, quiet);
}
