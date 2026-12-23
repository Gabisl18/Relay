// Real phone calls, through Twilio (https://www.twilio.com/docs/voice). A free trial
// account can call up to 5 verified numbers, and moves on at most 10 times in a call.
import { UserError } from "./rules.ts";

export type TwilioKeys = { sid?: string; token?: string; from?: string };

const calls = (sid: string) => `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls`;
const login = (keys: TwilioKeys) => ({ Authorization: `Basic ${btoa(`${keys.sid}:${keys.token}`)}` });

/** Proves that a request about a call comes from the address we gave Twilio. Only our server can make it. */
export async function callKey(token: string, callId: string): Promise<string> {
  const bytes = new TextEncoder();
  const secret = await crypto.subtle.importKey("raw", bytes.encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", secret, bytes.encode(`relay-call:${callId}`));
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The address Twilio asks for Relay's next words. */
export async function turnUrl(site: string, token: string, callId: string, turn: number): Promise<string> {
  return `${site}/functions/v1/call-turn?call=${callId}&turn=${turn}&key=${await callKey(token, callId)}`;
}

const MAX_SECONDS = 10 * 60; // No call can run longer, whatever happens.

export async function dial(keys: TwilioKeys, to: string, url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const form = new URLSearchParams({ To: to, Url: url, TimeLimit: String(MAX_SECONDS) });
  if (keys.from) form.set("From", keys.from);
  const ask = async () => {
    const response = await fetcher(`${calls(keys.sid!)}.json`, {
      method: "POST", headers: login(keys), body: form, signal: AbortSignal.timeout(30_000),
    });
    return { response, reply: await response.json().catch(() => ({})) };
  };
  let { response, reply } = await ask();
  // A free trial refuses the time limit before it dials. It ends calls after 10 minutes by itself.
  if (response.status === 400 && /trial accounts have limited parameter/i.test(reply.message ?? "")) {
    form.delete("TimeLimit");
    ({ response, reply } = await ask());
  }
  if (response.ok && reply.sid) return reply.sid;
  console.error("Twilio error", response.status, reply.code, reply.message);
  throw new UserError(
    reply.code === 21219 || reply.code === 21608
      ? "Twilio's free trial can only call numbers verified in its console. Your credit was returned."
      : "The phone service couldn't start the call. Your credit was returned.",
    502,
  );
}

const ENDED: Record<string, string> = {
  completed: "The call ended before anyone talked.",
  "no-answer": "Nobody picked up.",
  busy: "The line was busy.",
  failed: "The phone company couldn't connect the call.",
  canceled: "The call was canceled.",
};

/** Says whether a call has ended, and why nobody talked if that's what happened. */
export async function readCall(keys: TwilioKeys, id: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(`${calls(keys.sid ?? "")}/${encodeURIComponent(id)}.json`, {
    headers: login(keys), signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new UserError("Couldn't check on the call. Relay will try again.", 502);
  const { status } = await response.json();
  return { ended: status in ENDED, noAnswer: ENDED[status] ?? "" };
}

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A natural Google voice, the same character as on the website. */
export const PHONE_VOICE = "Google.en-US-Chirp3-HD-Kore";

/** Twilio's instructions: say the words, then listen for an answer (or hang up when there is no next address). */
export function speak(words: string, next: string | null, interruptible = true, voice = PHONE_VOICE): string {
  const say = (line: string) => `<Say voice="${escapeXml(voice)}" language="en-US">${escapeXml(line)}</Say>`;
  const listen = (inside: string) =>
    `<Gather input="speech" language="en-US" speechTimeout="auto" timeout="7" actionOnEmptyResult="true" method="POST" action="${escapeXml(next!)}">${inside}</Gather>`;
  const body = !next ? `${say(words)}<Hangup/>` : interruptible ? listen(say(words)) : say(words) + listen("");
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}
