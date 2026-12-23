// One step of a real call. Twilio sends what the other person said, and this
// answers with Relay's next words. Twilio waits at most 5 seconds.
import { firstWords, takeTurn } from "../_shared/ai.ts";
import { heardWords, linesOf, MAX_TURNS, saidGoodbye } from "../_shared/rules.ts";
import { adminClient, aiKeys, env, must } from "../_shared/server.ts";
import { callKey, phoneVoice, speak as twilioSpeak, turnUrl } from "../_shared/twilio.ts";

const xml = (body: string) => new Response(body, { headers: { "Content-Type": "text/xml" } });

Deno.serve(async (request) => {
  // TWILIO_VOICE is optional. It changes the voice of every call at once, without new code.
  let voice = env("TWILIO_VOICE");
  const speak = (words: string, next: string | null, interruptible = true) => twilioSpeak(words, next, interruptible, voice);
  const query = new URL(request.url).searchParams;
  const callId = query.get("call") ?? "";
  const turn = Number(query.get("turn"));
  const token = env("TWILIO_AUTH_TOKEN");
  if (request.method !== "POST" || !token || query.get("key") !== await callKey(token, callId)) {
    return new Response("Not allowed", { status: 403 });
  }

  try {
    const db = adminClient();
    const call = must(await db.from("calls").select("*, profiles(voice)").eq("call_id", callId).maybeSingle());
    voice ??= phoneVoice(call?.profiles?.voice);
    if (!call || call.status !== "calling" || call.mode !== "real") return xml(speak("Goodbye.", null));

    const next = (count: number) => turnUrl(env("SUPABASE_URL")!, token, callId, count);
    const said = linesOf(call.transcript, "Relay");
    if (turn < said.length || saidGoodbye(said[said.length - 1] ?? "")) {
      // Twilio asked again about a step that is already saved, so repeat the answer.
      const again = said[said.length - 1].slice("Relay: ".length);
      const over = said.length >= MAX_TURNS || saidGoodbye(again);
      return xml(speak(again, over ? null : await next(said.length), said.length > 1));
    }

    let words: string;
    let finished = false;
    let transcript = "";
    if (said.length === 0) {
      words = firstWords(call as Parameters<typeof firstWords>[0]);
      transcript = `Relay: ${words}`;
    } else {
      const heard = heardWords((await request.formData()).get("SpeechResult"));
      const last = said.length >= MAX_TURNS - 1;
      if (heard) {
        ({ words, finished, transcript } = await takeTurn(aiKeys(), call as Parameters<typeof takeTurn>[1], heard, last));
      } else if (last || said[said.length - 1].endsWith("Are you still there?")) {
        words = "I can't hear anyone, so I'll hang up now. Goodbye.";
        finished = true;
      } else {
        words = "Sorry, I didn't hear you. Are you still there?";
      }
      finished ||= last;
      transcript ||= `${call.transcript}\nRelay: ${words}`; // Nobody spoke, so only Relay's line is new.
    }

    must(await db.from("calls").update({ transcript }).eq("call_id", callId).eq("status", "calling"));
    // The first sentence says it's an AI, so nothing may cut it off.
    return xml(speak(words, finished ? null : await next(said.length + 1), said.length > 0));
  } catch (error) {
    console.error(error);
    return xml(speak("Sorry, something went wrong on my side. Someone will follow up. Goodbye.", null));
  }
});
