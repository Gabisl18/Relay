// Real phone calls, through Twilio (https://www.twilio.com/docs/voice). A free trial
// account can call up to 5 verified numbers, and moves on at most 10 times in a call.
import { UserError } from "./rules.ts";
import { findVoice } from "./voices.ts";

/** Twilio said no, so nobody's phone rang and the call cost nothing. */
export class Refused extends UserError {}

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

const toUrl = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (letter) => letter.charCodeAt(0));
const wordsKey = async (token: string, callId: string) =>
  crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`relay-words:${callId}:${token}`)), "AES-GCM", false, ["encrypt", "decrypt"]);

/** Locks words into an address, so logs can't show them and only our server can make one. */
export async function lockWords(token: string, callId: string, words: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await wordsKey(token, callId), new TextEncoder().encode(words)));
  return `${toUrl(iv)}.${toUrl(locked)}`;
}

/** The words again, or null if our server didn't lock them for this call. */
export async function openWords(token: string, callId: string, locked: string): Promise<string | null> {
  try {
    const [iv, words] = locked.split(".").map(fromUrl);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await wordsKey(token, callId), words));
  } catch {
    return null;
  }
}

/** Where Twilio gets the sound of these words in the user's own voice. */
export const soundUrl = async (site: string, token: string, callId: string, words: string) =>
  `${site}/functions/v1/call-voice?call=${callId}&words=${await lockWords(token, callId, words)}`;

const LONG = "&long=1";
/** The address Twilio asks for Relay's next words. `live` says that the live voice just ended, or that it was used before. `long` allows more turns than a free trial does. `region` is where the database is: Relay answers from there, because a trip across the country for each question to the database takes longer than the AI. */
export async function turnUrl(site: string, token: string, callId: string, turn: number, live?: "ended" | "before", long = false, region = ""): Promise<string> {
  return `${site}/functions/v1/call-turn?call=${callId}&turn=${turn}&key=${await callKey(token, callId)}${live ? `&live=${live}` : ""}${long ? LONG : ""}${/^[a-z]+(-[a-z0-9]+)+$/.test(region) ? `&forceFunctionRegion=${region}` : ""}`;
}

/** Twilio's errors for a number that nobody verified for this free trial. */
const NOT_VERIFIED = [21219, 21608, 573002];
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
  // A free trial refuses the time limit before it dials. It ends calls after 10 minutes by itself, and after 10 steps.
  if (response.status === 400 && /trial accounts have limited parameter/i.test(reply.message ?? "")) {
    form.delete("TimeLimit");
    form.set("Url", url.replace(LONG, ""));
    ({ response, reply } = await ask());
  }
  if (response.ok && reply.sid) return reply.sid;
  console.error("Twilio error", response.status, reply.code, reply.message);
  const Problem = response.status >= 400 && response.status < 500 ? Refused : UserError; // After Twilio's own failure, we can't be sure.
  throw new Problem(
    NOT_VERIFIED.includes(reply.code)
      ? "Relay is still on Twilio's free trial, which can only call numbers verified in Twilio. This number isn't verified there yet, so trying again won't help. No minutes were used."
      : "The phone service couldn't start the call. No minutes were used.",
    502,
  );
}

const numbers = (sid: string, path: string) => `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/${path}`;

/** Twilio can't or won't give a number, and asking again won't help. */
export class NoNumber extends Error {}

async function ask(keys: TwilioKeys, fetcher: typeof fetch, path: string, init: RequestInit = {}) {
  if (!keys.sid || !keys.token) throw new NoNumber("Twilio isn't set up.");
  const response = await fetcher(numbers(keys.sid, path), { ...init, headers: login(keys), signal: AbortSignal.timeout(30_000) });
  const reply = await response.json().catch(() => ({}));
  if (response.ok || response.status === 404) return reply;
  const problem = `Twilio number error ${response.status} ${reply.code}: ${reply.message}`;
  throw response.status === 429 || response.status >= 500 ? new Error(problem) : new NoNumber(problem);
}

/** A US number that is free to rent, or null. */
export async function findNumber(keys: TwilioKeys, area = "", fetcher: typeof fetch = fetch): Promise<string | null> {
  const query = new URLSearchParams({ VoiceEnabled: "true", PageSize: "1", ...(area ? { AreaCode: area } : {}) });
  return (await ask(keys, fetcher, `AvailablePhoneNumbers/US/Local.json?${query}`)).available_phone_numbers?.[0]?.phone_number ?? null;
}

const findRented = async (keys: TwilioKeys, label: string, fetcher: typeof fetch) =>
  (await ask(keys, fetcher, `IncomingPhoneNumbers.json?${new URLSearchParams({ FriendlyName: label })}`)).incoming_phone_numbers?.[0];

/** Rents a number, which costs money every month. The label is different for each subscription, so trying again never rents a second one. */
export async function rentNumber(keys: TwilioKeys, label: string, area: string, answerUrl: string, fetcher: typeof fetch = fetch) {
  let rented = await findRented(keys, label, fetcher);
  if (!rented) {
    const number = await findNumber(keys, area, fetcher);
    if (!number) throw new NoNumber("Twilio has no free number.");
    rented = await ask(keys, fetcher, "IncomingPhoneNumbers.json", {
      method: "POST", body: new URLSearchParams({ PhoneNumber: number, FriendlyName: label, VoiceUrl: answerUrl, VoiceMethod: "GET" }),
    });
  }
  if (!rented.sid || !rented.phone_number) throw new Error("Twilio's reply had no number.");
  return { id: rented.sid as string, number: rented.phone_number as string };
}

/** Gives a number back. Without its ID, the label finds it, in case a payment stopped halfway. */
export async function releaseNumber(keys: TwilioKeys, label: string, id: string | null, fetcher: typeof fetch = fetch) {
  const found = id ?? (await findRented(keys, label, fetcher))?.sid;
  if (found) await ask(keys, fetcher, `IncomingPhoneNumbers/${encodeURIComponent(found)}.json`, { method: "DELETE" });
}

const ENDED: Record<string, string> = {
  completed: "The call ended before anyone talked.",
  "no-answer": "Nobody picked up.",
  busy: "The line was busy.",
  failed: "The phone company couldn't connect the call.",
  canceled: "The call was canceled.",
};

/** Says whether a call has ended, how long it was after someone picked up, and why nobody talked if that's what happened. */
export async function readCall(keys: TwilioKeys, id: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(`${calls(keys.sid ?? "")}/${encodeURIComponent(id)}.json`, {
    headers: login(keys), signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new UserError("Couldn't check on the call. Relay will try again.", 502);
  const { status, duration } = await response.json();
  return { ended: status in ENDED, noAnswer: ENDED[status] ?? "", seconds: Number(duration) || 0 };
}

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A natural Google voice, the same character as on the website. */
export const PHONE_VOICE = "Google.en-US-Chirp3-HD-Kore";
/** The Google voice closest to the one the user chose. Twilio can't use the chosen one itself. */
export const phoneVoice = (chosen: unknown) => PHONE_VOICE.replace("Kore", findVoice(chosen)?.twilio ?? "Kore");

/** The question at the end of the opening. People often answer it before Relay has finished asking. */
const LAST_QUESTION = /^(.+[.!?])\s+([^.!?]+\?)$/s;

const gather = (next: string, inside: string, listenFor: number, endAfter = 1) =>
  `<Gather input="speech" language="en-US" speechModel="experimental_conversations" speechTimeout="${endAfter}" timeout="${listenFor}" actionOnEmptyResult="true" method="POST" action="${escapeXml(next)}">${inside}</Gather>`;

/** Twilio's instructions: press a key, if there is one, and listen without a word. `endAfter` is how many seconds of silence end what the other side says. */
export const listenOnly = (next: string, listenFor: number, key = "", endAfter = 1) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>${/^[\d*#]$/.test(key) ? `<Play digits="w${key}"/>` : ""}${gather(next, "", listenFor, endAfter)}</Response>`;

/** Twilio's instructions: say the words, then listen for an answer (or hang up when there is no next address). With `sound`, Twilio plays that instead of saying the words. `listenFor` is how many seconds of silence it waits.
 * Words that can't be interrupted are said before Twilio listens, except the question at their end: a yes to that must count the first time. */
export function speak(words: string, next: string | null, interruptible = true, voice = PHONE_VOICE, sound?: string, listenFor = 7): string {
  const say = (line: string) => sound ? `<Play>${escapeXml(sound)}</Play>` : `<Say voice="${escapeXml(voice)}" language="en-US">${escapeXml(line)}</Say>`;
  const listen = (inside: string) => gather(next!, inside, listenFor);
  const [, before, question] = (!interruptible && !sound && LAST_QUESTION.exec(words)) || [];
  const body = !next ? `${say(words)}<Hangup/>` : interruptible ? listen(say(words)) : question ? say(before) + listen(say(question)) : say(words) + listen("");
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
}

/** Hangs up without a word. */
export const HANG_UP = `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;

/** Twilio's instructions: send the call's sound to the bridge, and ask for the next step when the bridge is done. */
export function connectSound(bridge: string, details: Record<string, string>, next: string): string {
  // Twilio leaves out anything after a "?" in this address, so the details go in parameters.
  const parameters = Object.entries(details).map(([name, value]) => `<Parameter name="${name}" value="${escapeXml(value.slice(0, 400))}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${escapeXml(bridge.replace(/^http/, "ws"))}">${parameters}</Stream></Connect><Redirect method="POST">${escapeXml(next)}</Redirect></Response>`;
}
