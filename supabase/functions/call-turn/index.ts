// One step of a real call. Twilio sends what the other person said, and this
// answers with Relay's next words. Twilio waits at most 5 seconds.
import { nextWords } from "../_shared/ai.ts";
import { NOTES_LINE } from "../_shared/rules.ts";
import { adminClient, aiKeys, env, must } from "../_shared/server.ts";
import { callKey, MAX_TURNS, speak, turnUrl } from "../_shared/twilio.ts";

const xml = (body: string) => new Response(body, { headers: { "Content-Type": "text/xml" } });
const linesOf = (transcript: string | null, speaker: string) =>
  (transcript ?? "").split("\n").filter((line) => line.startsWith(`${speaker}: `));

Deno.serve(async (request) => {
  const query = new URL(request.url).searchParams;
  const callId = query.get("call") ?? "";
  const turn = Number(query.get("turn"));
  const token = env("TWILIO_AUTH_TOKEN");
  if (request.method !== "POST" || !token || query.get("key") !== await callKey(token, callId)) {
    return new Response("Not allowed", { status: 403 });
  }

  try {
    const db = adminClient();
    const call = must(await db.from("calls").select("*").eq("call_id", callId).maybeSingle());
    if (!call || call.status !== "calling" || call.mode !== "real") return xml(speak("Goodbye.", null));

    const next = (count: number) => turnUrl(env("SUPABASE_URL")!, token, callId, count);
    const said = linesOf(call.transcript, "Relay");
    if (turn < said.length) {
      // Twilio asked again about a step that is already saved, so repeat the answer.
      const again = said[said.length - 1].slice("Relay: ".length);
      const over = said.length >= MAX_TURNS || /goodbye\W*$/i.test(again);
      return xml(speak(again, over ? null : await next(said.length), said.length > 1));
    }

    let words: string;
    let finished = false;
    let transcript = call.transcript ? `${call.transcript}\n` : "";
    if (said.length === 0) {
      words = `${call.opening_line} ${NOTES_LINE}`;
    } else {
      // One line, so nobody can add a line that looks like Relay said it.
      const heard = String((await request.formData()).get("SpeechResult") ?? "").replace(/\s+/g, " ").trim().slice(0, 1000);
      const last = said.length >= MAX_TURNS - 1;
      if (heard) {
        transcript += `Business: ${heard}\n`;
        ({ words, finished } = await nextWords(aiKeys(), call.instructions, transcript, last));
      } else if (last || said[said.length - 1].endsWith("Are you still there?")) {
        words = "I can't hear anyone, so I'll hang up now. Goodbye.";
        finished = true;
      } else {
        words = "Sorry, I didn't hear you. Are you still there?";
      }
      finished ||= last;
    }

    must(await db.from("calls").update({ transcript: `${transcript}Relay: ${words}` }).eq("call_id", callId).eq("status", "calling"));
    // The first sentence says it's an AI, so nothing may cut it off.
    return xml(speak(words, finished ? null : await next(said.length + 1), said.length > 0));
  } catch (error) {
    console.error(error);
    return xml(speak("Sorry, something went wrong on my side. Someone will follow up. Goodbye.", null));
  }
});
