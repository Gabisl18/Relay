// Decides Relay's next step in a call through Twilio: say something, connect the live voice, or hang up.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { firstWords, notesLine } from "./ai.ts";
import { hasBridge, liveResult } from "./bridge.ts";
import { asksToWait, HOLDING, isScreening, isVoicemail, NOBODY_CAME, offersMessage, onlySaysHello, onlyThanks, refuses, VOICEMAIL_ANSWERED } from "./greeting.ts";
import { agreedToNotes, answersOf, ASKED_TO_WAIT, CAME_TO_PHONE, heardWords, isWaiting, linesOf, MAX_LONG_TURNS, MAX_TURNS, NOT_COUNTED, SAID_HELLO, saidGoodbye } from "./rules.ts";
import { type MenuState, pressedAgain, throughMenu } from "./menu.ts";
import { aiKeys, must } from "./server.ts";
import { MAX_LIVE_TURNS, mayUseLive, sayOnCall } from "./talking.ts";

export type Step =
  | { do: "hang up" }
  | { do: "live"; heard: string; turn: number }
  /** `next` is the number of the next step, or null when Relay hangs up after these words. `listenFor` is how many seconds of silence Relay waits, if not the usual 7. */
  | { do: "say"; words: string; next: number | null; interruptible: boolean; prepare?: boolean; listenFor?: number; menu?: MenuState }
  /** Presses a key in a phone menu, and waits. */
  | { do: "press"; key: string; next: number; listenFor: number; menu?: MenuState }
  /** Says nothing. `endAfter` is how many seconds of silence end what the other side says, if not the usual 1. */
  | { do: "listen"; next: number; listenFor: number; endAfter?: number; menu?: MenuState };

const wordsOf = (line = "") => line.slice(line.indexOf(": ") + 2);

/** Someone may still come to the phone. */
const WAIT_SECONDS = 25;
/** Twilio doesn't hear people who talk during the opening, before its question. They think they answered, so a short silence is enough to ask again. */
const FIRST_SECONDS = 3;
/** How often a hello gets a hello back, before the AI answers. */
const MOST_HELLOS = 2;
/** How often Relay says that it's still there. A free trial has too few steps for more. */
const MOST_HOLDS = 2;
const MOST_LONG_HOLDS = 8;
/** How often a phone that asks who is calling gets the opening again. */
const MOST_OPENINGS = 3;

/** The live voice is Google's, so a call in the user's own voice goes on without it. */
const mayGoLiveOn = async (db: SupabaseClient, call: Record<string, any>) => !call.own_voice && hasBridge() && await mayUseLive(db, call.user_id);

/** `menu` is what the last step remembered about a phone menu. */
export async function nextStep(db: SupabaseClient, call: Record<string, any>, turn: number, live: string | null, spoken: unknown, long = false, menu: MenuState = {}): Promise<Step> {
  const step = await decide(db, call, turn, live, spoken, long, menu);
  // Quiet steps count until the end of a free trial's call.
  return menu.quiet && step.do === "say" && !step.menu ? { ...step, menu: { quiet: menu.quiet } } : step;
}

async function decide(db: SupabaseClient, call: Record<string, any>, turn: number, live: string | null, spoken: unknown, long: boolean, menu: MenuState): Promise<Step> {
  const said = linesOf(call.transcript, "Relay");
  const last = wordsOf(said.at(-1));
  const usual = long ? MAX_LONG_TURNS : MAX_TURNS - (menu.quiet ?? 0);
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
    return { ...say(words, false, false), listenFor: them === ASKED_TO_WAIT ? WAIT_SECONDS : FIRST_SECONDS } as Step;
  };
  const hold = async (them?: string): Promise<Step> => {
    const holds = said.filter((line) => HOLDING.includes(wordsOf(line))).length;
    if (holds >= (long ? MOST_LONG_HOLDS : MOST_HOLDS)) return giveUp(`${NOBODY_CAME} ${NOT_COUNTED}`);
    const words = HOLDING[Math.min(holds, 1)];
    await save(words, them);
    return { ...say(words, false), listenFor: WAIT_SECONDS } as Step;
  };

  if (said.length === 0) {
    const words = firstWords(call as Parameters<typeof firstWords>[0]);
    await save(words);
    // The first sentence says it's an AI, so nothing may cut it off.
    return { ...say(words, false, false), prepare: await mayGoLiveOn(db, call), listenFor: FIRST_SECONDS } as Step;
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
    const pressed = pressedAgain(last, said.length);
    if (pressed) return pressed;
    const over = said.length >= most || saidGoodbye(last);
    return { do: "say", words: last, next: over ? null : said.length, interruptible: said.length > 1 };
  }

  if (!live && !agreedToNotes(call.transcript)) {
    const step = await throughMenu({ call, keys: aiKeys, heard, said, state: menu, long, save, giveUp, openAgain });
    if (step) return step;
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
    const hellos = linesOf(call.transcript, "Business").filter((line) => line === `Business: ${SAID_HELLO}`).length;
    if (!live && hellos < MOST_HELLOS && said.length < most - 2 && onlySaysHello(heard)) {
      const { opening_line } = call as { opening_line: string };
      const reason = hellos ? "I can hear you." : opening_line.slice(opening_line.indexOf(". ") + 1).trim(); // They heard the first sentence, that it's an AI.
      const words = `Hi! ${reason} ${notesLine(call as Parameters<typeof notesLine>[0])}`;
      await save(words, SAID_HELLO);
      return say(words, false);
    }
  }
  if (!heard && waiting) return hold();
  if (heard) {
    const mayGoLive = !live && !agreedToNotes(call.transcript) && await mayGoLiveOn(db, call);
    const { words, finished } = await sayOnCall(db, call, heard, mayGoLive || !!live, usual);
    if (!words) return { do: "live", heard, turn: said.length };
    return say(words, finished || said.length >= most - 1);
  }
  const quiet = said.length >= most - 1 || last.endsWith("Are you still there?");
  const missed = !quiet && !agreedToNotes(call.transcript) && last === firstWords(call as Parameters<typeof firstWords>[0]);
  const words = missed ? `Hello? Can you hear me? ${notesLine(call as Parameters<typeof notesLine>[0])}` : quiet ? "I can't hear anyone, so I'll hang up now. Goodbye." : "Sorry, I didn't hear you. Are you still there?";
  await save(words);
  return say(words, quiet);
}
