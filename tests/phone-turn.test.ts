// What Relay does next in a website call, with and without the live voice.
import { beforeEach, expect, test, vi } from "vitest";
const settings: Record<string, string | undefined> = {};
vi.mock("../supabase/functions/_shared/server", () => ({
  aiKeys: () => ({ openai: "k" }), env: (name: string) => settings[name], must: (result: { data: unknown }) => result.data,
  googleEmail: (user: { email: string }) => user.email, bridgeKey: async () => "bridge-key",
}));
import { nextStep } from "../supabase/functions/_shared/phone-turn";
import { soundTo } from "../supabase/functions/_shared/bridge";
import { connectSound } from "../supabase/functions/_shared/twilio";

const opening = "Relay: Hi, I'm an AI assistant calling on behalf of Dana. Is it OK if I take written notes on this call?";
const call = { call_id: "c1", user_id: "u1", status: "calling", mode: "real", opening_line: "Hi, I'm an AI assistant calling on behalf of Dana.", instructions: "x", purpose: "appointment", phone_number: "+13105550123", transcript: opening };
function database(email = "gabi@example.com") {
  const saved: string[] = [];
  const failed: string[] = [];
  const step: any = { eq: () => step, then: (done: (value: unknown) => void) => done({ data: null, error: null }) };
  return { saved, failed, rpc: async (name: string, { p_error }: { p_error: string }) => { failed.push(`${name}: ${p_error}`); return { data: null, error: null }; }, auth: { admin: { getUserById: async () => ({ data: { user: { email } } }) } }, from: () => ({ update: ({ transcript }: { transcript: string }) => { saved.push(transcript); return step; } }) } as any;
}
let asked: string[] = [];
/** The bridge and the AI. */
const online = (bridge: object | null, ai: object = { notes: "yes", words: "Great. Is seven OK?", finished: false }) => vi.stubGlobal("fetch", async (url: string) => {
  asked.push(String(url));
  if (!String(url).startsWith("https://bridge.example")) return Response.json({ choices: [{ message: { content: JSON.stringify(ai) } }] });
  if (!bridge) throw new Error("offline");
  return Response.json(bridge);
});
beforeEach(() => { asked = []; settings.LIVE_BRIDGE_URL = "https://bridge.example/"; settings.REAL_CALLER_EMAILS = "gabi@example.com"; });

test("after a yes, the call's sound goes to the bridge", async () => {
  online(null);
  expect(await nextStep(database(), { ...call, transcript: null }, 0, null, null)).toMatchObject({ do: "say", next: 1, interruptible: false, prepare: true });
  const db = database();
  expect(await nextStep(db, call, 1, null, "Yes, sure")).toEqual({ do: "live", heard: "Yes, sure", turn: 1 });
  expect(db.saved).toEqual([`${opening}\nBusiness: Yes, sure`]);
  // Twilio asks again when an answer got lost.
  expect(await nextStep(database(), { ...call, transcript: db.saved[0] }, 1, null, "Yes, sure")).toEqual({ do: "live", heard: "Yes, sure", turn: 1 });
  expect(asked).toEqual([]);
});

test("without the setting, or for other accounts, calls work the older way", async () => {
  online(null);
  expect(await nextStep(database("lior@example.com"), call, 1, null, "Yes, sure")).toMatchObject({ do: "say", words: "Great. Is seven OK?", next: 2 });
  settings.LIVE_BRIDGE_URL = undefined;
  expect(await nextStep(database(), call, 1, null, "Yes, sure")).toMatchObject({ do: "say", words: "Great. Is seven OK?", next: 2 });
  expect(await nextStep(database(), { ...call, transcript: null }, 0, null, null)).toMatchObject({ prepare: false });
});

test("a no to notes never reaches the bridge", async () => {
  online(null, { notes: "no", words: "Okay.", finished: true });
  expect(await nextStep(database(), call, 1, null, "No, don't write anything")).toMatchObject({ do: "say", next: null });
  expect(asked.some((url) => url.includes("bridge"))).toBe(false);
});

test("when the live voice is done, Relay hangs up, says its last words, or goes on", async () => {
  const after = (more: string) => ({ ...call, transcript: `${opening}\nBusiness: Yes\n${more}` });
  online({ next: "hang up" });
  expect(await nextStep(database(), after("Relay: Thanks. Goodbye."), 1, "ended", null)).toEqual({ do: "hang up" });
  online({ next: "last words" });
  expect(await nextStep(database(), { ...call, transcript: `${opening}\nBusiness: (not saved)\nRelay: That's fine. Goodbye.` }, 1, "ended", null)).toMatchObject({ words: "That's fine. Goodbye.", next: null });
  online({ next: "go on", unanswered: "Seven is full." });
  const db = database();
  expect(await nextStep(db, after("Relay: Is seven OK?"), 1, "ended", null)).toMatchObject({ do: "say", words: "Great. Is seven OK?", next: 3 });
  expect(db.saved).toEqual([`${opening}\nBusiness: Yes\nRelay: Is seven OK?\nBusiness: Seven is full.\nRelay: Great. Is seven OK?`]);
  online(null); // The bridge is gone, and nobody knows what they said last.
  expect(await nextStep(database(), after("Relay: Is seven OK?"), 1, "ended", null)).toMatchObject({ words: "Sorry, I missed that. Could you say it again?", next: 3 });
  expect(await nextStep(database(), after("Relay: Thanks. Goodbye."), 1, "ended", null)).toEqual({ do: "hang up" });
  // It doesn't go back to the live voice in the same call.
  expect(await nextStep(database(), after("Relay: Is seven OK?"), 2, "before", "Yes")).toMatchObject({ do: "say" });
});

test("the call's secret is a parameter, and what they said can't change Twilio's instructions", async () => {
  const { url, details } = await soundTo("c1", 'Yes"/><Dial>');
  const xml = connectSound(url, details, "https://x.co/?a=1&b=2");
  expect(xml).toContain('<Connect><Stream url="wss://bridge.example/call/c1"><Parameter name="key" value="bridge-key"/><Parameter name="heard" value="Yes&quot;/&gt;&lt;Dial&gt;"/></Stream></Connect>');
  expect(xml).toMatch(/<\/Connect><Redirect method="POST">https:\/\/x.co\/\?a=1&amp;b=2<\/Redirect>/);
});

test("Relay hangs up on voicemail and uses no minutes, but not on a person", async () => {
  online(null, { notes: "unclear", words: "Sure.", finished: false });
  for (const heard of ["is not available. Please leave a message after the tone", "you have reached the voicemail box of", "at the beep"]) {
    const db = database();
    expect(await nextStep(db, call, 1, null, heard), heard).toEqual({ do: "hang up" });
    expect(db.failed[0]).toMatch(/^fail_call: Voicemail answered.*No minutes were used/);
    expect(db.saved).toEqual([]);
  }
  for (const heard of ["She's not available, can I take a message?", "Who's calling?"]) {
    const db = database();
    expect(await nextStep(db, call, 1, null, heard), heard).toMatchObject({ do: "say" });
    expect(db.failed).toEqual([]);
  }
  // After a yes, "leave it in the mailbox" is part of the conversation.
  expect(await nextStep(database(), { ...call, transcript: `${opening}\nBusiness: Yes\nRelay: Where should it go?` }, 2, null, "In the mailbox")).toMatchObject({ do: "say" });
});

test("a phone that asks who is calling hears the opening again, once", async () => {
  online(null, { notes: "unclear", words: "I'm an AI.", finished: false });
  const db = database();
  const step = await nextStep(db, call, 1, null, "Please state your name and reason for calling");
  expect(step).toMatchObject({ do: "say", next: 2, interruptible: false });
  expect((step as { words: string }).words).toContain("I'm an AI assistant calling on behalf of Dana");
  expect(db.saved[0]).toContain("Business: (asked Relay to wait)");
  expect(asked).toEqual([]);
});

/** Runs a whole call. Each answer is what Twilio heard next, and "" is silence. */
async function wholeCall(answers: string[], long = false) {
  const db = database();
  let transcript = opening;
  const steps: any[] = [];
  for (const heard of answers) {
    const turn = transcript.split("\n").filter((line) => line.startsWith("Relay: ")).length;
    steps.push(await nextStep(db, { ...call, transcript }, turn, null, heard, long));
    transcript = db.saved.at(-1) ?? transcript;
  }
  return { steps, transcript, failed: db.failed as string[] };
}
const HELLO = "Hi, I'm an AI assistant calling on behalf of Dana. Is it OK if I take written notes on this call?";

test("Relay waits while a phone screens the call, and whoever picks up hears that it's an AI", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null);
  // Relay talks over the question, so it hears only the end.
  const { steps, transcript } = await wholeCall(["I'll see if this person is available.", "", "Thanks. Please stay on the line.", "Hello?", "Yes, sure"]);
  expect(steps.map((step) => step.words)).toEqual([HELLO, "Thank you, I'll hold.", "I'm still here.", HELLO, "Great. Is seven OK?"]);
  expect(steps.map((step) => step.listenFor)).toEqual([25, 25, 25, 3, undefined]);
  expect(steps[3].interruptible).toBe(false);
  expect(transcript).not.toContain("Hello?");
  expect(asked).toHaveLength(1); // The AI answers only after the yes.
});

test("nobody comes to the phone, so Relay hangs up, says why and uses no minutes", async () => {
  online(null);
  const { steps, failed } = await wholeCall(["Please state your name and reason for calling", "", "", ""]);
  expect(steps.at(-1)).toEqual({ do: "hang up" });
  expect(failed).toEqual([expect.stringMatching(/^fail_call: Relay was asked to wait, and nobody came.*No minutes were used\.$/)]);
  expect((await wholeCall(["Please state your name", "Please leave a message"])).failed[0]).toContain("Voicemail answered");
  expect((await wholeCall(["Please hold.", "", "", "", ""], true)).failed).toEqual([]); // An upgraded account can wait longer.
});

test("a yes heard while waiting isn't a yes to notes, and a refusal isn't answered with the opening", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null, { notes: "no", words: "Sorry.", finished: true });
  const yes = await wholeCall(["I'll see if this person is available", "Yes"]);
  expect(yes.steps[1].words).toBe(HELLO);
  expect(yes.transcript).not.toContain("Business: Yes");
  expect((await wholeCall(["I'll see if this person is available", "No thanks"])).steps[1]).toMatchObject({ next: null });
  expect((await wholeCall(["I'll see if this person is available", "No, this is her sister"])).steps[1].words).toBe(HELLO);
});

test("an unclear answer after screening gets the same second chance as on any call", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null, { notes: "unclear", words: "I'm an AI.", finished: false });
  const { steps } = await wholeCall(["I'll see if this person is available", "Hello?", "What is this?"]);
  expect(steps[2]).toMatchObject({ words: "I'm an AI. Is it OK if I take written notes?", next: 4 });
});

test("only words that ask Relay to wait make it wait", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null);
  for (const heard of ["Please hold.", "One moment, let me see if she's available", "Hang on"]) {
    expect((await wholeCall([heard])).steps[0], heard).toMatchObject({ words: "Thank you, I'll hold.", listenFor: 25 });
  }
  for (const heard of ["Hold on, who is this?", "Yes, one moment is fine", "Thank you"]) {
    expect((await wholeCall([heard])).steps[0].listenFor, heard).toBeUndefined();
  }
});

test("someone who talked during the opening is asked again, and a hello doesn't use up their chances", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null, { notes: "unclear", words: "I'm an AI.", finished: false });
  const ASK = "Is it OK if I take written notes on this call?";
  const withReason = { ...call, opening_line: `${call.opening_line} It works.` };
  const first = await nextStep(database(), { ...withReason, transcript: null }, 0, null, null);
  expect(first).toMatchObject({ interruptible: false, listenFor: 3 });
  // The first words got lost, so Twilio reports silence.
  const { steps, transcript } = await wholeCall(["", "Hello?", "Hi, hello?", "Who?", "What?", "Huh?", "What?"], true);
  expect(steps.map((step) => step.words)).toEqual([
    `Hello? Can you hear me? ${ASK}`, expect.stringMatching(/^Hi! .*notes on this call\?$/), `Hi! I can hear you. ${ASK}`,
    "I'm an AI. Is it OK if I take written notes?", "I'm an AI. I just need a yes or no first. Can I take written notes?",
    "I'm an AI. If you'd rather not, just say no. Can I take written notes?", expect.stringMatching(/Goodbye\.$/),
  ]);
  expect(transcript).not.toMatch(/Hello\?$/m);
  const db = database();
  expect(await nextStep(db, { ...withReason, transcript: opening }, 1, null, "Hello?")).toMatchObject({ words: `Hi! It works. ${ASK}` });
  expect(db.saved[0]).toContain("Business: (said hello)");
  expect((await wholeCall(["Yes, sure"])).steps[0].words).not.toMatch(/^Hi!/);
  expect((await wholeCall(["", "", ""])).steps.at(-1)).toMatchObject({ words: expect.stringContaining("hang up now"), next: null });
});

test("with an upgraded Twilio account, a call isn't cut short after 9 turns", async () => {
  settings.LIVE_BRIDGE_URL = undefined;
  online(null);
  const turns = (count: number) => ({ ...call, transcript: [opening, ...Array.from({ length: count - 1 }, (_, i) => `Business: Yes ${i}\nRelay: And number ${i}?`)].join("\n") });
  expect(await nextStep(database(), turns(8), 8, null, "Yes")).toMatchObject({ do: "say", next: null });
  expect(await nextStep(database(), turns(8), 8, null, "Yes", true)).toMatchObject({ do: "say", next: 9 });
  expect(await nextStep(database(), turns(39), 39, null, "Yes", true)).toMatchObject({ do: "say", next: null });
});
