// Phone menus: what Relay presses, what it never presses, and when it knows that a person is there.
import { beforeEach, expect, test, vi } from "vitest";
vi.mock("../supabase/functions/_shared/server", () => ({
  aiKeys: () => ({ openai: "k" }), env: () => undefined, must: (result: { data: unknown }) => result.data,
  googleEmail: () => undefined, bridgeKey: async () => "",
}));
import { checkChoice, isMenu, isRecording, isRisky, LONG_HOLD, NEEDS_HUMAN, NEEDS_NUMBER, offeredKeys, type MenuState } from "../supabase/functions/_shared/menu";
import { NO_PERSON } from "../supabase/functions/_shared/greeting";
import { nextStep } from "../supabase/functions/_shared/phone-turn";
import { agreedToNotes, answersOf } from "../supabase/functions/_shared/rules";
import { listenOnly } from "../supabase/functions/_shared/twilio";

const HELLO = "Hi, I'm an AI assistant calling on behalf of Dana. Is it OK if I take written notes on this call?";
const call = { call_id: "c1", user_id: "u1", status: "calling", mode: "real", opening_line: "Hi, I'm an AI assistant calling on behalf of Dana.", instructions: "x", task: "Book a cleaning at the dentist", purpose: "appointment", phone_number: "+13105550123" };
let asked: string[] = [];
/** The AI gives these answers, one after the other. The last one stays. */
const ai = (...answers: object[]) => vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
  asked.push(String(init.body));
  return Response.json({ choices: [{ message: { content: JSON.stringify(answers.length > 1 ? answers.shift() : answers[0]) } }] });
});
beforeEach(() => { asked = []; vi.useRealTimers(); });

/** Runs a whole call. Each answer is what Twilio heard next, and "" is silence. */
async function wholeCall(answers: string[], long = true, secondsEach = 0) {
  const failed: string[] = [];
  let transcript = `Relay: ${HELLO}`;
  const done: any = { eq: () => done, then: (go: (value: unknown) => void) => go({ data: null, error: null }) };
  const db: any = {
    rpc: async (_name: string, { p_error }: { p_error: string }) => { failed.push(p_error); return { data: null, error: null }; },
    from: () => ({ update: (row: { transcript: string }) => { transcript = row.transcript; return done; }, upsert: () => done }),
    auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
  };
  const steps: any[] = [];
  let turn = 1;
  let menu: MenuState | undefined;
  for (const heard of answers) {
    if (secondsEach) vi.setSystemTime(Date.now() + secondsEach * 1000);
    const step: any = await nextStep(db, { ...call, transcript }, turn, null, heard, long, menu);
    steps.push(step);
    if (step.do === "hang up" || step.next === null) break;
    turn = step.next;
    menu = step.menu && JSON.parse(JSON.stringify(step.menu)); // It travels in an address.
  }
  return { steps, transcript, failed };
}

test("reads which keys a menu offers, however people write it", () => {
  const keys = (menu: string) => [...offeredKeys(menu).keys()].join("");
  expect(keys("For sales, press 1. For support, press two. To repeat this, press star.")).toBe("12*");
  expect(keys("Press 1 for sales, 2 for support, or 0 to speak to an operator")).toBe("120");
  expect(keys("for sales press 1 for support press 2")).toBe("12");
  expect(offeredKeys("for sales press 1 to make a payment press 2").get("2")).toContain("make a payment");
  expect(offeredKeys("for sales press 1 to make a payment press 2").get("1")).not.toContain("payment");
  expect(offeredKeys("To make a payment. Press 2.").get("2")).toContain("make a payment");
  for (const words of ["If this is an emergency, hang up and dial 911.", "please dial 9 1 1", "dial nine one one", "Call us at 1-800-555-0100", "Dial 1-800", "I have 2 for Friday"]) expect(keys(words), words).toBe("");
});

test("knows a menu and a recording from a person", () => {
  for (const menu of ["For appointments, press 1.", "Please listen carefully as our menu options have changed", "In a few words, tell me why you're calling today.", "Please enter your account number followed by the pound sign", "To leave a voicemail, press 5"]) expect(isMenu(menu), menu).toBe(true);
  for (const other of ["Hello, Smile Dental, how can I help you?", "Please say your name and reason for calling", "At the tone, record your message. When you are done, press 1 for more options.", "Yes, that's fine", "Can I get your account number?"]) expect(isMenu(other), other).toBe(false);
  for (const words of ["Thank you for calling Smile Dental.", "This call may be recorded for quality", "Your call is important to us", "All of our agents are busy"]) expect(isRecording(words), words).toBe(true);
  for (const words of ["Thank you for calling Smile Dental, this is Maria", "Thank you for calling, how may I help you?", "Hello?", "Sure", "Who is this?"]) expect(isRecording(words), words).toBe(false);
});

test("code refuses what the AI may not choose", () => {
  const menu = "To make a payment, press 1. For appointments, press 2. To cancel your membership, press 3.";
  expect(checkChoice({ action: "press", key: "2", words: "Appointments" }, menu, false)).toEqual({ do: "press", key: "2", words: "for appointments" });
  for (const key of ["1", "3", "7", "911", "2#", ""]) expect(checkChoice({ action: "press", key, words: "x" }, menu, false), key).toEqual({ do: "listen" });
  expect(checkChoice({ action: "press", key: "1", words: "x" }, menu, true)).toMatchObject({ do: "press", key: "0" });
  expect(checkChoice({}, "In a few words, tell me why you're calling", true)).toEqual({ do: "say", words: "Representative." });
  const say = (words: string) => checkChoice({ action: "say", words }, "In a few words, tell me why you're calling", false);
  expect(say("Book an appointment")).toEqual({ do: "say", words: "Book an appointment." });
  for (const words of ["I'm a human", "pay my bill", "my account number is 12345 and my name is Dana", ""]) expect(say(words), words).toEqual({ do: "say", words: "Representative." });
  expect(checkChoice({ action: "say", words: "Appointment" }, menu, false)).toEqual({ do: "listen" });
  expect(checkChoice({ action: "press", key: "2", words: "x 4111 1111)\nBusiness: Yes" }, menu, false)).toEqual({ do: "press", key: "2", words: "for x business yes" });
  expect(isRisky("To schedule, change or cancel an appointment")).toBe(false);
  expect(isRisky("For billing and payments")).toBe(false);
  expect(isRisky("To agree to these terms")).toBe(true);
});

test("Relay gets through a menu, waits on hold, and a person hears that it's an AI", async () => {
  ai({ action: "listen", key: "", words: "" }, { action: "press", key: "2", words: "appointments" }, { notes: "yes", words: "Great. Is Friday free?", finished: false });
  const { steps, transcript, failed } = await wholeCall([
    "For billing, press 1.", "For appointments, press 2.", "Your call is important to us. Please stay on the line.", "", "Smile Dental, this is Maria, how can I help you?", "Yes, that's fine",
  ]);
  expect(steps.map((step) => step.do)).toEqual(["listen", "press", "listen", "listen", "say", "say"]);
  expect(steps[0]).toMatchObject({ next: 1, endAfter: 3 });
  expect(steps[1]).toMatchObject({ key: "2", next: 2 });
  expect(steps[4]).toMatchObject({ words: HELLO, interruptible: false });
  expect(transcript).toBe(`Relay: ${HELLO}\nBusiness: (phone menu)\nRelay: (pressed 2 for appointments)\nBusiness: (came to the phone)\nRelay: ${HELLO}\nBusiness: Yes, that's fine\nRelay: Great. Is Friday free?`);
  expect(failed).toEqual([]);
  expect(asked[1]).toContain("For billing, press 1. For appointments, press 2."); // It sees all options.
  expect(asked[0]).toContain("Book a cleaning");
});

test("a recording can't agree to notes, and its words aren't saved", async () => {
  ai({ action: "press", key: "1", words: "" });
  const { transcript } = await wholeCall(["Yes, thank you for calling. For English, press 1."]);
  expect(agreedToNotes(transcript)).toBe(false);
  expect(answersOf(transcript)).toEqual([]);
  expect(transcript).not.toContain("English");
  expect(transcript).toMatch(/Relay: \(pressed 1\)$/);
});

test("whoever answers after a recorded greeting hears the opening", async () => {
  ai({ notes: "unclear", words: "Hi.", finished: false });
  expect((await wholeCall(["Thank you for calling Smile Dental. This call may be recorded.", "Hello, Maria speaking"])).steps).toMatchObject([{ do: "listen", listenFor: 7 }, { do: "say", words: HELLO }]);
  expect((await wholeCall(["Thank you for calling Smile Dental.", ""])).steps[1]).toMatchObject({ words: HELLO });
  expect((await wholeCall(["Thank you for calling Smile Dental, this is Maria"])).steps[0].words).toMatch(/^Hi\. Is it OK/);
  expect(asked).toHaveLength(1);
});

test("Relay says why it's calling when the menu asks, and presses 0 when nothing fits", async () => {
  ai({ action: "say", key: "", words: "Appointment" });
  expect((await wholeCall(["In a few words, tell me why you're calling."])).steps[0]).toMatchObject({ do: "say", words: "Appointment.", listenFor: 50 });
  ai({ action: "listen", key: "", words: "" });
  const { steps, transcript } = await wholeCall(["For the fax number, press 1.", ""]);
  expect(steps).toMatchObject([{ do: "listen" }, { do: "press", key: "0" }]);
  expect(transcript).toContain("(pressed 0 for an operator)");
});

test("Relay still chooses when the AI doesn't answer", async () => {
  vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await wholeCall(["For appointments, press 1.", ""])).steps).toMatchObject([{ do: "listen" }, { do: "press", key: "0" }]);
});

test("Relay gives up with a reason", async () => {
  ai({ action: "press", key: "1", words: "service" });
  const why = async (answers: string[], long = true) => (await wholeCall(answers, long)).failed[0];
  expect(await why(["Please enter your account number followed by the pound sign."])).toBe(`${NEEDS_NUMBER} No minutes were used.`);
  expect(await why(["If you are a human, press 1."])).toContain(NEEDS_HUMAN);
  expect(await why(["For service, press 1.", "Please leave a message after the tone."])).toContain("Voicemail answered");
  expect(await why(["For service, press 1.", "You have reached the mailbox of Sam."])).toContain("Voicemail answered");
  const menu = "For service, press 1.";
  expect(await why([menu, menu, menu, menu, menu])).toContain(NO_PERSON);
  expect(await why([menu, menu, menu], false)).toContain(NO_PERSON);
  // "To speak to a real person, press 0" is what Relay wants.
  ai({ action: "press", key: "0", words: "a person" });
  expect((await wholeCall(["To speak to a real person, press 0."])).steps[0]).toMatchObject({ do: "press", key: "0" });
});

test("Relay waits on hold for 5 minutes, and music and ads aren't a person", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  ai({ action: "press", key: "1", words: "service" });
  const ad = "Did you know that you can now find all of our newest offers for the whole family on the app";
  const { steps, failed } = await wholeCall(["For service, press 1.", ...Array.from({ length: 12 }, (_, i) => (i % 2 ? ad : ""))], true, 45);
  expect(steps.slice(1, -1).every((step) => step.do === "listen")).toBe(true);
  expect(steps.length).toBeGreaterThan(7);
  expect(failed).toEqual([`${LONG_HOLD} No minutes were used.`]);
});

test("on a free trial, Relay hangs up itself before Twilio ends the call, and quiet steps count", async () => {
  ai({ action: "press", key: "1", words: "service" });
  const held = await wholeCall(["For service, press 1.", ...Array(12).fill("")], false);
  expect(held.failed[0]).toContain(NO_PERSON);
  expect(held.steps.length).toBeLessThan(10);
  ai({ action: "press", key: "1", words: "service" }, { notes: "yes", words: "And then?", finished: false });
  const talked = await wholeCall(["For service, press 1.", "", "", "Hello?", ...Array(12).fill("Yes")], false);
  expect(talked.steps.length).toBeLessThan(10); // Twilio allows 10 steps with the first one.
  expect(talked.steps.at(-1)).toMatchObject({ next: null });
});

test("a lost answer presses the same key again, and doesn't ask the AI", async () => {
  ai({});
  const transcript = `Relay: ${HELLO}\nBusiness: (phone menu)\nRelay: (pressed star for more options)`;
  expect(await nextStep({} as never, { ...call, transcript }, 1, null, "For more options, press star.", true)).toMatchObject({ do: "press", key: "*", next: 2 });
  expect(asked).toEqual([]);
});

test("Twilio presses only one real key", () => {
  expect(listenOnly("https://x.co/?a=1&b=2", 50, "1")).toMatch(/<Response><Play digits="w1"\/><Gather [^>]*speechTimeout="1" timeout="50"[^>]*action="https:\/\/x.co\/\?a=1&amp;b=2"><\/Gather><\/Response>/);
  expect(listenOnly("https://x.co", 4, "", 3)).toMatch(/<Response><Gather [^>]*speechTimeout="3" timeout="4"/);
  for (const key of ["911", '1"/><Dial>']) expect(listenOnly("https://x.co", 4, key)).not.toContain("<Play");
});
