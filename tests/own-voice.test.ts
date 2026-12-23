// The copy of the user's own voice: whose voice, what people hear first, and that it can always be deleted.
import { beforeEach, expect, test, vi } from "vitest";
const settings: Record<string, string | undefined> = {};
vi.mock("../supabase/functions/_shared/server", () => ({
  aiKeys: () => ({ openai: "k" }), env: (name: string) => settings[name], must: (result: { data: unknown; error?: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); return result.data; },
  googleEmail: (user: { email: string }) => user.email, bridgeKey: async () => "bridge-key",
}));
import { firstWords } from "../supabase/functions/_shared/ai";
import { deleteCopy, makeCopy, ownVoiceSound, wordsIn } from "../supabase/functions/_shared/elevenlabs";
import { chooseOwnVoice, newWords, readAloud, wrongWith } from "../supabase/functions/_shared/own-voice";
import { nextStep } from "../supabase/functions/_shared/phone-turn";
import { openingLine } from "../supabase/functions/_shared/rules";
import { lockWords, openWords, soundUrl, speak } from "../supabase/functions/_shared/twilio";
import { findVoice, OWN_VOICE, withCopiedVoice } from "../supabase/functions/_shared/voices";

beforeEach(() => { settings.ELEVENLABS_API_KEY = "secret-key"; settings.REAL_CALLER_EMAILS = "gabi@example.com"; settings.LIVE_BRIDGE_URL = "https://bridge.example"; });

const opening = openingLine("Dr. Dana Kim", "I'd like to book a table.");
const plan = { call_id: "c1", user_id: "u1", status: "planned", opening_line: opening, instructions: "x", purpose: "appointment", phone_number: "+13105550123", transcript: null, own_voice: false };
/** A database with one user, and what was saved in it. */
function database({ voice = OWN_VOICE as string | null, copy = "v1" as string | null, email = "gabi@example.com", broken = false } = {}) {
  const saved: object[] = [];
  const answer = (table: string) => table === "profiles" ? { voice } : table === "own_voices" ? { voice_id: copy } : null;
  const from = (table: string) => {
    const result = () => ({ data: answer(table), error: broken && table === "own_voices" ? { message: "down" } : null });
    const step: any = { eq: () => step, select: () => step, single: async () => result(), maybeSingle: async () => result(), update: (change: object) => { saved.push(change); return step; }, then: (done: (value: unknown) => void) => done({ data: null, error: null }) };
    return step;
  };
  return { saved, from, rpc: async () => ({ data: null, error: null }), auth: { admin: { getUserById: async () => ({ data: { user: { email } } }) } } } as any;
}

test("the first sentence says that it's an AI and that the voice is copied", () => {
  const words = firstWords({ ...plan, own_voice: true });
  expect(words).toMatch(/^Hi, I'm an AI assistant with a copied voice, calling on behalf of Dr\. Dana Kim\. I'd like to book a table\./);
  expect(firstWords(plan)).toMatch(/^Hi, I'm an AI assistant calling on behalf of Dr\. Dana Kim\./);
  expect(findVoice(OWN_VOICE)).toBeUndefined(); // So everything that doesn't know it uses the usual voice.
});

test("only an approved account that chose its own copy gets it, and any problem means the usual voice", async () => {
  const uses = async (options: Parameters<typeof database>[0], more = {}) => {
    const call = { ...plan, ...more };
    const db = database(options);
    await chooseOwnVoice(db, call);
    return [call.own_voice, db.saved];
  };
  expect(await uses({})).toEqual([true, [{ own_voice: true }]]);
  for (const options of [{ voice: null }, { voice: "Zoey" }, { copy: null }, { email: "sam@example.com" }, { broken: true }]) expect(await uses(options), JSON.stringify(options)).toEqual([false, []]);
  // Without a place for the words about the copy, there is no copy.
  expect(await uses({}, { opening_line: "Hello there." })).toEqual([false, []]);
  expect(await uses({ voice: null }, { own_voice: true })).toEqual([false, [{ own_voice: false }]]);
  settings.ELEVENLABS_API_KEY = undefined;
  expect(await uses({})).toEqual([false, []]);
});

test("a call in the user's own voice never changes to Google's live voice", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).includes("bridge.example")) throw new Error("The bridge was asked.");
    return Response.json({ choices: [{ message: { content: JSON.stringify({ notes: "yes", words: "Great. Is seven OK?", finished: false }) } }] });
  });
  const call = { ...plan, status: "calling", mode: "real", own_voice: true };
  expect(await nextStep(database(), call, 0, null, null)).toMatchObject({ do: "say", words: firstWords(call), interruptible: false, prepare: false });
  const answered = { ...call, transcript: `Relay: ${firstWords(call)}` };
  expect(await nextStep(database(), answered, 1, null, "Yes, sure")).toMatchObject({ do: "say", words: "Great. Is seven OK?" });
});

test("Twilio plays the sound, and only our server can choose the words", async () => {
  const url = await soundUrl("https://x.co", "secret", "c1", "Is 7 OK for Dana?");
  expect(url).not.toMatch(/Dana|secret/);
  const locked = new URL(url).searchParams.get("words")!;
  expect(await openWords("secret", "c1", locked)).toBe("Is 7 OK for Dana?");
  for (const [token, call, words] of [["other", "c1", locked], ["secret", "c2", locked], ["secret", "c1", `${locked.slice(0, -3)}AAA`], ["secret", "c1", ""], ["secret", "c1", "hello"]]) expect(await openWords(token, call, words)).toBeNull();
  expect(await lockWords("secret", "c1", "Hi")).not.toBe(await lockWords("secret", "c1", "Hi"));
  const xml = speak("Hi", "https://x.co/next", true, undefined, url);
  expect(xml).toMatch(/<Gather [^>]*><Play>https:[^<]*&amp;words=[^<]*<\/Play><\/Gather>/);
  expect(xml).not.toContain("<Say");
});

test("a recording needs today's words, the permission and the whole text", () => {
  const words = "amber harbor tiger window garden";
  const text = readAloud(words).join(" ");
  expect(wrongWith(text, words)).toBeNull();
  expect(wrongWith(text.replace("tiger", "tired").toUpperCase(), words)).toBeNull(); // One word may be misheard.
  expect(wrongWith(text, "candle dragon eagle forest hammer")).toContain("five words");
  expect(wrongWith(text.replace("my own voice", "a voice"), words)).toContain("first sentence");
  expect(wrongWith(readAloud(words)[0], words)).toContain("too short");
  expect(new Set(newWords().split(" ")).size).toBe(5);
  expect(newWords()).not.toBe(newWords());
});

/** A pretend ElevenLabs that answers in order. */
const eleven = (...answers: [unknown, number?][]) => {
  const sent: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push(`${init.method} ${url}`);
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("k");
    const [body, status = 200] = answers.shift()!;
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { fetcher, sent };
};
const sound = new Blob(["x"], { type: "audio/webm" });

test("a voice that ElevenLabs protects is deleted at once and refused", async () => {
  expect(await makeCopy("k", "Relay", sound, eleven([{ voice_id: "v1", requires_verification: false }]).fetcher)).toBe("v1");
  for (const flag of [{ requires_verification: true }, { requires_verification: false, library_voice_match: { library_voice_id: "x" } }]) {
    const { fetcher, sent } = eleven([{ voice_id: "v2", ...flag }], [{ status: "ok" }]);
    await expect(makeCopy("k", "Relay", sound, fetcher)).rejects.toThrow("couldn't confirm");
    expect(sent[1]).toBe("DELETE https://api.elevenlabs.io/v1/voices/v2");
  }
  await expect(makeCopy("k", "Relay", sound, eleven([{ detail: { code: "voice_limit_reached" } }, 400]).fetcher)).rejects.toThrow("no room");
});

test("deleting counts only when the voice is gone", async () => {
  await deleteCopy("k", "v1", eleven([{ status: "ok" }]).fetcher);
  await deleteCopy("k", "v1", eleven([{ detail: { code: "voice_not_found" } }, 404]).fetcher);
  await expect(deleteCopy("k", "v1", eleven([{ detail: { code: "internal_error" } }, 500]).fetcher)).rejects.toThrow("couldn't be deleted");
  await expect(deleteCopy(undefined, "v1")).rejects.toThrow("isn't set up");
});

test("sound and words come back, and a refusal is an error so another voice can speak", async () => {
  expect(await wordsIn("k", sound, eleven([{ text: "Hello" }]).fetcher)).toBe("Hello");
  const { fetcher, sent } = eleven([{}]);
  await ownVoiceSound("k", "v1", "Hi", "mp3_22050_32", fetcher);
  expect(sent[0]).toBe("POST https://api.elevenlabs.io/v1/text-to-speech/v1/stream?output_format=mp3_22050_32");
  await expect(ownVoiceSound("k", "v1", "Hi", "mp3_22050_32", eleven([{ detail: { code: "insufficient_credits" } }, 402]).fetcher)).rejects.toThrow("isn't available");
});

test("the usual opening is the only one that changes", () => {
  expect(withCopiedVoice("Hello there.")).toBe("Hello there.");
  expect(withCopiedVoice(withCopiedVoice(opening))).toBe(withCopiedVoice(opening));
});
