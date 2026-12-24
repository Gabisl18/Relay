import { expect, test } from "vitest";
import { firstWords, planCall, takeTurn } from "../supabase/functions/_shared/ai";
import { AREA_CODES } from "../supabase/functions/_shared/area-codes";
import { isUsNumber, phoneFromChat, phoneIn, readState, rulesFor, stricterPurpose } from "../supabase/functions/_shared/calling-rules";
import { agreedToNotes, ASK_LINE, NOTES_LINE } from "../supabase/functions/_shared/rules";

const ai = (result: unknown) =>
  (async () => Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] })) as unknown as typeof fetch;
const NEW_YORK = "+12125550123";
const CALIFORNIA = "+13105550123";
const rules = (phone_number: string | null, purpose = "appointment") => rulesFor({ phone_number, purpose });
const live = (phone_number: string | null, more = "") => {
  const call = { opening_line: "Hi, I'm an AI.", instructions: "x", phone_number, purpose: "appointment" };
  return { ...call, transcript: `Relay: ${firstWords(call)}${more}` };
};

test("the state comes from the area code, and strict or unknown states mean asking first", () => {
  expect(rules(NEW_YORK)).toMatchObject({ state: "New York", areaCode: "212", askFirst: false });
  expect(rules(CALIFORNIA)).toMatchObject({ state: "California", askFirst: true });
  expect(rules("+17875550123").state).toBe("Puerto Rico");
  // Toll-free, Canada, another country and no number at all: the state isn't known.
  for (const number of ["+18005550123", "+14165550123", "+442079460000", null]) {
    expect(rules(number), String(number)).toMatchObject({ state: null, areaCode: null, askFirst: true });
  }
});

test("every area code belongs to one state, and every state has a name", () => {
  const codes = Object.values(AREA_CODES).flatMap((list) => list.split(" "));
  expect(new Set(codes).size).toBe(codes.length);
  for (const list of Object.values(AREA_CODES)) expect(rules(`+1${list.slice(0, 3)}5550123`).state).toMatch(/^[A-Z].{3,}/);
});

test("sales, surveys and debt collection can't be real calls, and an unknown purpose is 'other'", async () => {
  expect(["sales", "survey", "debt"].map((purpose) => rules(NEW_YORK, purpose).realCall)).toEqual([false, false, false]);
  expect(["personal", "appointment", "service", "other"].every((purpose) => rules(NEW_YORK, purpose).realCall)).toBe(true);
  const plan = (purpose: string) => planCall({ openai: "k" }, "Dana", { task: "t", businessName: "b" }, ai({ reason: "r", instructions: "i", purpose }));
  expect((await plan("sales")).purpose).toBe("sales");
  expect((await plan("toString")).purpose).toBe("other");
});

test("Relay says it's an AI first everywhere, then tells or asks about notes", () => {
  expect(live(NEW_YORK).transcript).toBe(`Relay: Hi, I'm an AI. ${NOTES_LINE}`);
  expect(live(CALIFORNIA).transcript).toBe(`Relay: Hi, I'm an AI. ${ASK_LINE}`);
});

test("in a strict state nothing is saved until they say yes", async () => {
  const unclear = ai({ words: "I'm calling for Dana, about your secret.", finished: false, notes: "unclear" });
  const first = await takeTurn({ openai: "k" }, live(CALIFORNIA), "My secret", false, unclear);
  expect(first.transcript).not.toContain("secret");
  // Relay reacts to them and asks for notes, but the reaction isn't saved, because it can show what they said.
  expect(first).toMatchObject({ finished: false, words: "I'm calling for Dana, about your secret. Is it OK if I take written notes?" });

  const second = await takeTurn({ openai: "k" }, { ...live(CALIFORNIA), transcript: first.transcript }, "My secret", false, unclear);
  expect(second).toMatchObject({ finished: false, words: expect.stringContaining("yes or no") });
  const third = await takeTurn({ openai: "k" }, { ...live(CALIFORNIA), transcript: second.transcript }, "My secret", false, unclear);
  expect(third).toMatchObject({ finished: false, words: expect.stringContaining("just say no") });
  const fourth = await takeTurn({ openai: "k" }, { ...live(CALIFORNIA), transcript: third.transcript }, "My secret", false, unclear);
  expect(fourth.finished).toBe(true);
  expect(second.transcript + third.transcript + fourth.transcript).not.toContain("secret");
  expect(agreedToNotes(fourth.transcript)).toBe(false);

  // People interrupt long answers, so the question about notes comes soon.
  const long = ai({ words: "Hi, I'm an AI assistant calling for Dana. She asked me to tell you about dinner, and I can explain everything once you're ready.", finished: false, notes: "unclear" });
  expect((await takeTurn({ openai: "k" }, live(CALIFORNIA), "Who?", false, long)).words).toBe("Hi, I'm an AI assistant calling for Dana. Is it OK if I take written notes?");

  const no = await takeTurn({ openai: "k" }, live(CALIFORNIA), "No notes", false, ai({ words: "OK", finished: false, notes: "no" }));
  expect(no.finished).toBe(true);

  const yes = await takeTurn({ openai: "k" }, { ...live(CALIFORNIA), transcript: second.transcript }, "Yes, fine", false, ai({ words: "A table?", finished: false, notes: "yes" }));
  expect(yes.transcript).toContain("Business: Yes, fine\nRelay: A table?");
  expect(agreedToNotes(yes.transcript)).toBe(true);
});

test("elsewhere they are told, and saying no at any time ends the call and erases the notes", async () => {
  const told = await takeTurn({ openai: "k" }, live(NEW_YORK), "Hello", false, ai({ words: "A table?", finished: false, notes: "unclear" }));
  expect(told.transcript).toContain("Business: Hello\nRelay: A table?");
  const no = await takeTurn({ openai: "k" }, { ...live(NEW_YORK), transcript: told.transcript }, "Stop writing this down", false, ai({ words: "OK", finished: false, notes: "no" }));
  expect(no.finished).toBe(true);
  expect(no.transcript).not.toMatch(/Hello|Stop writing|A table/);
  expect(agreedToNotes(no.transcript)).toBe(false);
});

test("the state from the chat can make the rules stricter, never looser", () => {
  const said = (phone_number: string | null, stated_state: string) => rulesFor({ phone_number, purpose: "appointment", stated_state });
  expect(said(NEW_YORK, "CA")).toMatchObject({ state: "California", areaCode: null, askFirst: true });
  expect(said(CALIFORNIA, "NY")).toMatchObject({ state: "New York", askFirst: true });
  expect(said(null, "NY").askFirst).toBe(true);
  expect(said(NEW_YORK, "NY").askFirst).toBe(false);
  expect([readState("florida"), readState(" wa "), readState("Paris"), readState(null)]).toEqual(["FL", "WA", null, null]);
});

test("the stricter of the two purposes counts, and personal calls need the person's yes", () => {
  expect(stricterPurpose("sales", "appointment")).toBe("sales");
  expect(stricterPurpose("appointment", "sales")).toBe("sales");
  expect(stricterPurpose("personal", "appointment")).toBe("personal");
  expect(stricterPurpose("other", "service")).toBe("service");
  expect(["personal", "other", "appointment", "service"].map((purpose) => rules(NEW_YORK, purpose).needsYes)).toEqual([true, true, false, false]);
});

test("calls Relay pays for go only to normal US numbers", () => {
  for (const good of ["+12125550123", "+18005550123"]) expect(isUsNumber(good)).toBe(true);
  for (const bad of ["+19005550123", "+12129765555", "+14165550123", "+447700900123", "+1911", "+12121550123"]) expect(isUsNumber(bad)).toBe(false);
});

test("a phone number with a missing digit is noticed, and other numbers aren't mistaken for one", () => {
  expect(phoneIn("Call me at 212555012 and remind me")).toEqual({ wrong: 9 });
  expect(phoneIn("Call me at +1 212 555 012")).toEqual({ wrong: 10 });
  for (const good of ["Call (212) 555-0123 today", "2125550123", "1-212-555-0123", "it's +12125550123."]) expect(phoneIn(good)).toEqual({ number: "+12125550123" });
  expect(phoneIn("+44 7700 900123")).toEqual({ number: "+447700900123" });
  for (const none of ["A table for 4 at 7 on 2026-12-23", "My account number is 123456789", "Friday, 6:30 or 7:30", "12/23/2026 at 7"]) expect(phoneIn(none)).toBeNull();
});

test("the call goes to a number that can exist and that the user typed", () => {
  expect(phoneFromChat("+1212555012", ["Call me at 212555012", "sorry, 212 555 0123"])).toBe("+12125550123");
  expect(phoneFromChat("", ["Call 212 555 0123", "Skip"])).toBe("+12125550123");
  expect(phoneFromChat("+1212555012", ["Call me at 212555012", "Skip"])).toBeNull();
  expect(phoneFromChat("+13105550123", ["Call the restaurant"])).toBeNull();
});
