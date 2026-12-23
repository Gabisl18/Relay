import { expect, test } from "vitest";
import { nextWords } from "../supabase/functions/_shared/ai";
import { callKey, dial, PHONE_VOICE, readCall, speak, turnUrl } from "../supabase/functions/_shared/twilio";

const keys = { sid: "AC1", token: "secret", from: "+15550100000" };
const answer = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
const ai = (result: unknown) => answer({ choices: [{ message: { content: JSON.stringify(result) } }] });

test("each call has its own key, and it needs our secret", async () => {
  const key = await callKey("secret", "call-1");
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(await callKey("secret", "call-2")).not.toBe(key);
  expect(await callKey("other", "call-1")).not.toBe(key);
  expect(await turnUrl("https://x.co", "secret", "call-1", 0)).toBe(`https://x.co/functions/v1/call-turn?call=call-1&turn=0&key=${key}`);
});

test("words can't break Twilio's instructions, and the first line can't be interrupted", () => {
  expect(speak("Tom & <Hangup/>", null)).toContain("Tom &amp; &lt;Hangup/&gt;</Say><Hangup/>");
  expect(speak("Hi", "https://x.co/?a=1&b=2", false)).toMatch(/<\/Say><Gather .*action="https:\/\/x.co\/\?a=1&amp;b=2"><\/Gather>/);
  expect(speak("Hi", "https://x.co", true)).toMatch(/<Gather [^>]*><Say/);
  expect(speak("Hi", null)).toContain(`voice="${PHONE_VOICE}"`);
  expect(speak("Hi", null, true, "Polly.Joanna")).toContain('voice="Polly.Joanna"');
});

test("dialing sends the number and address, and explains an unverified number", async () => {
  let sent = "";
  const ok = (async (_url: string, init: RequestInit) => { sent = String(init.body); return Response.json({ sid: "CA1" }); }) as unknown as typeof fetch;
  expect(await dial(keys, "+15550101234", "https://x.co", ok)).toBe("CA1");
  expect(Object.fromEntries(new URLSearchParams(sent))).toEqual({ To: "+15550101234", Url: "https://x.co", TimeLimit: "600", From: "+15550100000" });
  await expect(dial(keys, "+15550101234", "https://x.co", answer({ code: 21219 }, 400))).rejects.toThrow("verified");
  await expect(dial(keys, "+15550101234", "https://x.co", answer({}, 500))).rejects.toThrow("couldn't start");
});

test("a call is over only when Twilio says so", async () => {
  expect((await readCall(keys, "CA1", answer({ status: "in-progress" }))).ended).toBe(false);
  expect(await readCall(keys, "CA1", answer({ status: "no-answer" }))).toEqual({ ended: true, noAnswer: "Nobody picked up." });
});

test("Relay always answers, and always says goodbye when it ends the call", async () => {
  expect(await nextWords({ openai: "k" }, "i", "t", false, ai({ words: "Is 7:30 OK?", finished: false }))).toEqual({ words: "Is 7:30 OK?", finished: false, notes: "unclear" });
  expect(await nextWords({ openai: "k" }, "i", "t", false, ai({ words: "Thank you.", finished: true }))).toEqual({ words: "Thank you. Goodbye.", finished: true, notes: "unclear" });
  expect((await nextWords({ openai: "k" }, "i", "t", true, ai({ words: "And one more thing?", finished: false }))).finished).toBe(true);
  expect((await nextWords({ openai: "k" }, "i", "t", false, answer({}, 500))).words).toContain("say that again");
  expect((await nextWords({ openai: "k" }, "i", "t", true, answer({}, 500))).words).toMatch(/Goodbye\.$/);
});

test("a free trial that refuses the time limit is asked again without it, and only once", async () => {
  const sent: string[] = [];
  const trial = (async (_: string, init: RequestInit) => {
    sent.push(String(init.body));
    return String(init.body).includes("TimeLimit")
      ? Response.json({ code: 0, message: "Invalid or disallowed parameters provided - trial accounts have limited parameter access" }, { status: 400 })
      : Response.json({ sid: "CA9" }, { status: 201 });
  }) as unknown as typeof fetch;
  expect(await dial({ sid: "AC1", token: "t" }, "+12125550123", "https://x.co", trial)).toBe("CA9");
  expect(sent).toHaveLength(2);
  expect(Object.fromEntries(new URLSearchParams(sent[1]))).toEqual({ To: "+12125550123", Url: "https://x.co" });
});
