import { PDFDocument } from "pdf-lib";
import { expect, test } from "vitest";
import { BEFORE_PLAN, wrongNumber, chat, planCall, practiceCall, readEvent, summarizeCall } from "../supabase/functions/_shared/ai";
import { buildReport } from "../supabase/functions/_shared/report";

// A stand-in for the AI service, so the tests need no key and cost nothing.
function fakeAi(answer: unknown, provider: "openai" | "gemini" = "openai") {
  const requests: { url: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init.body)) });
    const text = JSON.stringify(answer);
    return Response.json(provider === "openai"
      ? { choices: [{ message: { content: text } }] }
      : { candidates: [{ content: { parts: [{ text }] } }] });
  }) as unknown as typeof fetch;
  return { fetcher, requests };
}
const request = { task: "Book a table", businessName: "Luna" };

test("the plan always has the AI disclosure and the safety rules, even if the AI leaves them out", async () => {
  const { fetcher, requests } = fakeAi({ reason: "I'd like a table.", instructions: "Say you are Dana." });
  const plan = await planCall({ openai: "k" }, "Dana", request, fetcher);
  expect(plan.openingLine).toMatch(/^Hi, I'm an AI assistant calling on behalf of Dana\./);
  expect(plan.instructions).toContain("RULES THAT ALWAYS APPLY");
  expect(requests[0].url).toContain("api.openai.com");
});

test("Gemini is used when there is no OpenAI key", async () => {
  const { fetcher, requests } = fakeAi({ reason: "r", instructions: "i" }, "gemini");
  await planCall({ gemini: "k" }, "Dana", request, fetcher);
  expect(requests[0].url).toContain("generativelanguage.googleapis.com");
});

test("no AI key, an AI error and an unusable answer all give a clear message", async () => {
  await expect(planCall({}, "Dana", request)).rejects.toThrow("isn't set up");
  const broken = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
  await expect(planCall({ openai: "k" }, "Dana", request, broken)).rejects.toThrow("didn't answer");
  await expect(planCall({ openai: "k" }, "Dana", request, fakeAi({ reason: "" }).fetcher)).rejects.toThrow("incomplete");
});

test("a practice call starts with Relay's opening line", async () => {
  const { fetcher } = fakeAi({ turns: [{ speaker: "Business", words: "Hello!" }] });
  const text = await practiceCall({ openai: "k" }, { business_name: "Luna", opening_line: "Hi, I'm an AI.", instructions: "" }, fetcher);
  expect(text).toBe("Relay: Hi, I'm an AI.\nBusiness: Hello!");
});

test("a summary with an unknown outcome is refused", async () => {
  const good = { outcome: "done", summary: "Booked.", details: ["Friday 7:30"], next_steps: [] };
  expect(await summarizeCall({ openai: "k" }, "t", "x", fakeAi(good).fetcher)).toEqual({ ...good, event: null });
  await expect(summarizeCall({ openai: "k" }, "t", "x", fakeAi({ ...good, outcome: "great" }).fetcher)).rejects.toThrow("incomplete");
});

test("an agreed time is kept for the calendar only when it's a real time in the coming year", async () => {
  const now = new Date("2026-12-23T15:00:00Z");
  const { fetcher, requests } = fakeAi({ outcome: "done", summary: "Booked.", details: [], next_steps: [], event_title: "Dinner at Luna", event_start: "2026-12-25T19:00" });
  expect((await summarizeCall({ openai: "k" }, "t", "x", fetcher, now)).event).toEqual({ title: "Dinner at Luna", start: "2026-12-25T19:00" });
  expect(JSON.stringify(requests)).toContain("Wednesday, December 23, 2026");
  for (const start of ["", "Friday at 7", "2026-02-30T10:00", "2026-12-25T25:00", "2026-11-01T10:00", "2029-01-01T10:00"]) expect(readEvent("Dinner", start, now), start).toBeNull();
  expect(readEvent("", "2026-12-25T19:00", now)).toBeNull();
});

test("the PDF report handles long text, long words and other alphabets", async () => {
  const bytes = await buildReport({
    business_name: "Café \u201cLuna\u201d", task: "Book \u05e9\u05dc\u05d5\u05dd", mode: "practice", outcome: "done", summary: "x".repeat(400),
    details: ["7:30"], next_steps: [], transcript: "Relay: hello there friend\n".repeat(120),
  }, new Date("2026-12-22"));
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
});

test("the chat makes a plan only when it knows who to call and why", async () => {
  const answer = { reply: "Your plan is ready.", ready: true, business_name: "Luna", phone_number: "", task: "Book a table for 4", purpose: "appointment", backup: "7:30 also works" };
  const turns = [{ sender: "user" as const, body: "Book Luna for 4" }];
  const { fetcher, requests } = fakeAi(answer);
  expect(await chat({ openai: "k" }, "Dana", turns, fetcher)).toMatchObject({ ready: true, businessName: "Luna" });
  expect(JSON.stringify(requests[0].body)).toContain("User: Book Luna for 4");
  expect((await chat({ openai: "k" }, "Dana", turns, fakeAi({ ...answer, business_name: "" }).fetcher)).ready).toBe(false);
  await expect(chat({ openai: "k" }, "Dana", turns, fakeAi({ ...answer, reply: "" }).fetcher)).rejects.toThrow("didn't have an answer");
});

test("before the first plan, code makes sure the user hears about the backup and the limits, once", async () => {
  const answer = { reply: "Ready.", ready: true, business_name: "Luna", task: "Book a table for 4", purpose: "appointment", suggestions: ["Friday"] };
  const first = [{ sender: "user" as const, body: "Book Luna for 4" }];
  expect(await chat({ openai: "k" }, "Dana", first, fakeAi(answer).fetcher)).toMatchObject({ ready: false, reply: BEFORE_PLAN, brief: { suggestions: ["Skip"] } });
  const later = [...first, { sender: "relay" as const, body: BEFORE_PLAN }, { sender: "user" as const, body: "Skip" }];
  expect(await chat({ openai: "k" }, "Dana", later, fakeAi(answer).fetcher)).toMatchObject({ ready: true, brief: { suggestions: [] } });
});

test("what Relay knows is cleaned up, whatever the AI sends", async () => {
  const turns = [{ sender: "user" as const, body: "Hi" }];
  const odd = { reply: "Hello", purpose: "toString", state: "Narnia", goal: 5, backup: "x".repeat(900), suggestions: ["a", "b", "c", "d"] };
  const { brief } = await chat({ openai: "k" }, "Dana", turns, fakeAi(odd).fetcher);
  expect(brief).toMatchObject({ purpose: "other", state: "", goal: "", limits: "", suggestions: ["a", "b", "c"] });
  expect(brief.backup).toHaveLength(200);
  expect((await chat({ openai: "k" }, "Dana", turns, fakeAi({ reply: "Hello", state: "california" }).fetcher)).brief).toMatchObject({ purpose: "", state: "CA" });
});

test("the goal, the backup and the limits reach the call even if the AI's plan leaves them out", async () => {
  const brief = { purpose: "service" as const, who: "Gym", goal: "Cancel today", backup: "Skipped", limits: "Don't accept an offer", state: "", suggestions: [] };
  const { instructions } = await planCall({ openai: "k" }, "Dana", { ...request, brief }, fakeAi({ reason: "r", instructions: "Call the gym." }).fetcher);
  expect(instructions).toContain("Goal: Cancel today\nDon't say or agree to: Don't accept an offer");
  expect(instructions).not.toContain("Skipped");
  expect(instructions.indexOf("RULES THAT ALWAYS APPLY")).toBeGreaterThan(instructions.indexOf("Goal:")); // The rules come last.
});

test("a wrong phone number stops the plan until the user fixes it or skips it", async () => {
  const answer = { reply: "Ready.", ready: true, business_name: "Dana", task: "Remind Dana to submit", purpose: "personal", goal: "Remind", backup: "None", phone_number: "+1212555012" };
  const first = [{ sender: "user" as const, body: "Call me at 212555012" }];
  expect(await chat({ openai: "k" }, "Dana", first, fakeAi(answer).fetcher)).toMatchObject({ ready: false, reply: wrongNumber(9) });
  const next = (body: string) => chat({ openai: "k" }, "Dana", [...first, { sender: "relay", body: wrongNumber(9) }, { sender: "user", body }], fakeAi(answer).fetcher);
  expect((await next("212 555 0123")).ready).toBe(true);
  expect((await next("Practice without a number")).ready).toBe(true);
});

test("the chat returns the search words, and is told never to make up a number", async () => {
  const answer = { reply: "Ready.", ready: true, business_name: "Mike's Pizza", phone_number: "", search: "Mike's Pizza, New Haven, CT", task: "Ask if they're open", purpose: "service", backup: "Ask for hours" };
  const { fetcher, requests } = fakeAi(answer);
  expect(await chat({ openai: "k" }, "Dana", [{ sender: "user", body: "call mikes piza in new havn" }], fetcher))
    .toMatchObject({ search: "Mike's Pizza, New Haven, CT", phoneNumber: "" });
  expect(JSON.stringify(requests[0].body)).toContain("Never write, guess or remember a phone number yourself");
});

test("the chat offers the Google lookup only when it's set up", async () => {
  const instructions = async (canLookUp?: boolean) => {
    const { fetcher, requests } = fakeAi({ reply: "Which town?" });
    await chat({ openai: "k" }, "Dana", [{ sender: "user", body: "call Luna" }], fetcher, canLookUp);
    return JSON.stringify(requests[0].body);
  };
  expect(await instructions(true)).toContain("look it up on Google");
  expect(await instructions()).not.toContain("look it up on Google");
  expect(await instructions()).toContain("You can't look up phone numbers");
});
