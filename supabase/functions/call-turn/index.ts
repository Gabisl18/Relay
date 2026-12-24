// One step of a real call. Twilio sends what the other person said, and this
// answers with Relay's next words. Twilio waits at most 5 seconds.
import { prepareLive, soundTo } from "../_shared/bridge.ts";
import type { MenuState } from "../_shared/menu.ts";
import { nextStep } from "../_shared/phone-turn.ts";
import { adminClient, env, must } from "../_shared/server.ts";
import { callKey, connectSound, HANG_UP, listenOnly, lockWords, openWords, phoneVoice, soundUrl, speak as twilioSpeak, turnUrl } from "../_shared/twilio.ts";

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;
const xml = (body: string) => new Response(body, { headers: { "Content-Type": "text/xml" } });

Deno.serve(async (request) => {
  // TWILIO_VOICE is optional. It changes the voice of every call at once, without new code.
  let voice = env("TWILIO_VOICE");
  const query = new URL(request.url).searchParams;
  const callId = query.get("call") ?? "";
  const live = query.get("live");
  const long = query.get("long") === "1";
  const token = env("TWILIO_AUTH_TOKEN");
  if (request.method !== "POST" || !token || query.get("key") !== await callKey(token, callId)) {
    return new Response("Not allowed", { status: 403 });
  }

  try {
    const db = adminClient();
    const call = must(await db.from("calls").select("*, profiles(voice)").eq("call_id", callId).maybeSingle());
    voice ??= phoneVoice(call?.profiles?.voice);
    if (!call || call.status !== "calling" || call.mode !== "real") return xml(twilioSpeak("Goodbye.", null, true, voice));

    // What Relay remembers about a phone menu goes along in the address, locked.
    const address = async (turn: number, used?: "ended" | "before", menu?: MenuState) =>
      await turnUrl(env("SUPABASE_URL")!, token, callId, turn, used, long, env("DATABASE_REGION")) + (menu ? `&menu=${await lockWords(token, callId, JSON.stringify(menu))}` : "");
    const menu: MenuState = JSON.parse(await openWords(token, callId, query.get("menu") ?? "") ?? "{}");
    const form = await request.formData().catch(() => null);
    const heard = String(form?.get("SpeechResult") ?? "").trim();
    const step = await nextStep(db, call, Number(query.get("turn")), live, heard, long, menu);
    // Shows whether Twilio heard people well. Never what they said.
    console.log(`Step ${query.get("turn")}: heard ${heard ? heard.split(/\s+/).length : 0} words, confidence ${form?.get("Confidence") ?? "none"}. Relay will ${step.do}.`);
    if (step.do === "hang up") return xml(HANG_UP);
    if (step.do === "press" || step.do === "listen") {
      return xml(listenOnly(await address(step.next, undefined, step.menu), step.listenFor, step.do === "press" ? step.key : "", step.do === "listen" ? step.endAfter : 1));
    }
    if (step.do === "live") {
      const { url, details } = await soundTo(callId, step.heard);
      return xml(connectSound(url, details, await address(step.turn, "ended")));
    }
    if (step.prepare) {
      const preparing = prepareLive(callId);
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(preparing);
    }
    const sound = call.own_voice ? await soundUrl(env("SUPABASE_URL")!, token, callId, step.words) : undefined;
    return xml(twilioSpeak(step.words, step.next === null ? null : await address(step.next, live ? "before" : undefined, step.menu), step.interruptible, voice, sound, step.listenFor));
  } catch (error) {
    console.error(error);
    return xml(twilioSpeak("Sorry, something went wrong on my side. Someone will follow up. Goodbye.", null, true, voice));
  }
});
