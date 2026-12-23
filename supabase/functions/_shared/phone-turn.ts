// Decides Relay's next step in a call through Twilio: say something, connect the live voice, or hang up.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { firstWords } from "./ai.ts";
import { hasBridge, liveResult } from "./bridge.ts";
import { asksToWait, HOLDING, isScreening, isVoicemail, NOBODY_CAME, offersMessage, onlyThanks, refuses, VOICEMAIL_ANSWERED } from "./greeting.ts";
import { agreedToNotes, answersOf, ASKED_TO_WAIT, CAME_TO_PHONE, heardWords, isWaiting, linesOf, MAX_LONG_TURNS, MAX_TURNS, NOT_COUNTED, saidGoodbye } from "./rules.ts";
import { must } from "./server.ts";
import { MAX_LIVE_TURNS, mayUseLive, sayOnCall } from "./talking.ts";

export type Step =
  | { do: "hang up" }
  | { do: "live"; heard: string; turn: number }
  /** `next` is the number of the next step, or null when Relay hangs up after these words. With `wait`, Relay listens longer, because someone may still come to the phone. */
  | { do: "say"; words: string; next: number | null; interruptible: boolean; prepare?: boolean; wait?: boolean };

const wordsOf = (line = "") => line.slice(line.indexOf(": ") + 2);

/** How often Relay says that it's still there. A free trial has too few steps for more. */
const MOST_HOLDS = 2;
const MOST_LONG_HOLDS = 8;
/** How often a phone that asks who is calling gets the opening again. */
const MOST_OPENINGS = 3;

/** The live voice is Google's, so a call in the user's own voice goes on without it. */
const mayGoLiveOn = async (db: SupabaseClient, call: Record<string, any>) => !call.own_voice && hasBridge() && await mayUseLive(db, call.user_id);

export async function nextStep(db: SupabaseClient, call: Record<string, any>, turn: number, live: string | null, spoken: unknown, long = false): Promise<Step> {
  const said = linesOf(call.transcript, "Relay");
  const last = wordsOf(said.at(-1));
  const usual = long ? MAX_LONG_TURNS : MAX_TURNS;
  const most = live ? MAX_LIVE_TURNS : usual;
  const say = (words: string, finished: boolean, interruptible = true): Step => ({ do: "say", words, next: finished ? null : said.length + 1, interruptible });
  /** `them` is what to write for the other side, if they said anything. */
  const save = async (words: string, them?: string) => must(await db.from("calls").update({
    transcript: [call.transcript, them && `Business: ${them}`, `Relay: ${words}`].filter(Boolean).join("\n"),
  }).eq("call_id", call.call_id).eq("status", "calling"));
  const giveUp = async (reason: string): Promise<Step> => {
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: reason }));
    return { do: "hang up" };
  };
  const openAgain = async (them: string): Promise<Step> => {
    const words = firstWords(call as Parameters<typeof firstWords>[0]);
    await save(words, them);
    return { ...say(words, false, false), wait: them === ASKED_TO_WAIT } as Step;
  };
  const hold = async (them?: string): Promise<Step> => {
    const holds = said.filter((line) => HOLDING.includes(wordsOf(line))).length;
    if (holds >= (long ? MOST_LONG_HOLDS : MOST_HOLDS)) return giveUp(`${NOBODY_CAME} ${NOT_COUNTED}`);
    const words = HOLDING[Math.min(holds, 1)];
    await save(words, them);
    return { ...say(words, false), wait: true } as Step;
  };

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

  const waiting = !live && isWaiting(call.transcript);
  if (heard && !agreedToNotes(call.transcript)) {
    if (isVoicemail(heard) || (waiting && offersMessage(heard))) return giveUp(VOICEMAIL_ANSWERED);
    if (isScreening(heard) && !answersOf(call.transcript).length) {
      // Their phone passes on what it hears, so Relay says again who it is and why it calls.
      const openings = said.filter((line) => line === said[0]).length;
      return openings < MOST_OPENINGS ? openAgain(ASKED_TO_WAIT) : hold(ASKED_TO_WAIT);
    }
    if (asksToWait(heard) || (waiting && onlyThanks(heard))) return hold(ASKED_TO_WAIT);
    // Someone came to the phone. They may not have heard that this is an AI, so nothing counts as an answer before the opening.
    if (waiting && !refuses(heard)) return openAgain(CAME_TO_PHONE);
  }
  if (!heard && waiting) return hold();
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
