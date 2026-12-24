import { expect, test } from "vitest";
import { nextWords, quickest } from "../supabase/functions/_shared/ai";
import { callKey, dial, findNumber, NoNumber, PHONE_VOICE, phoneVoice, readCall, releaseNumber, rentNumber, speak, turnUrl } from "../supabase/functions/_shared/twilio";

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

test("Relay answers from the place where the database is, if that is set", async () => {
  const address = await turnUrl("https://x.co", "secret", "call-1", 0, undefined, true, "us-west-2");
  expect(address).toMatch(/&long=1&forceFunctionRegion=us-west-2$/);
  expect(await turnUrl("https://x.co", "secret", "call-1", 0, undefined, false, "west&x=1")).not.toContain("west");
});

test("words can't break Twilio's instructions, and the first line can't be interrupted", () => {
  expect(speak("Tom & <Hangup/>", null)).toContain("Tom &amp; &lt;Hangup/&gt;</Say><Hangup/>");
  expect(speak("Hi", "https://x.co/?a=1&b=2", false)).toMatch(/<\/Say><Gather .*action="https:\/\/x.co\/\?a=1&amp;b=2"><\/Gather>/);
  expect(speak("Hi", "https://x.co", true)).toMatch(/<Gather [^>]*><Say/);
  // Only the question at the end can be answered early. The sentence that says it's an AI comes before Twilio listens.
  const opening = speak("Hi, I'm an AI assistant calling on behalf of Dana. It works. Is it OK if I take written notes?", "https://x.co", false);
  expect(opening).toMatch(/It works\.<\/Say><Gather [^>]*><Say [^>]*>Is it OK if I take written notes\?<\/Say><\/Gather>/);
  expect(speak("I'm an AI. Is that OK?", "https://x.co", false, PHONE_VOICE, "https://x.co/sound")).toMatch(/<\/Play><Gather [^>]*><\/Gather>/); // One recording can't be split.
  expect(opening).toMatch(/speechModel="experimental_conversations" speechTimeout="1"/); // This model doesn't work with "auto".
  expect(speak("Hi", "https://x.co")).toContain('timeout="7"');
  expect(speak("Hi", "https://x.co", true, PHONE_VOICE, undefined, 25)).toContain('timeout="25"');
  expect(speak("Hi", null)).toContain(`voice="${PHONE_VOICE}"`);
  expect(speak("Hi", null, true, "Polly.Joanna")).toContain('voice="Polly.Joanna"');
});

test("dialing sends the number and address, and explains an unverified number", async () => {
  let sent = "";
  const ok = (async (_url: string, init: RequestInit) => { sent = String(init.body); return Response.json({ sid: "CA1" }); }) as unknown as typeof fetch;
  expect(await dial(keys, "+15550101234", "https://x.co", ok)).toBe("CA1");
  expect(Object.fromEntries(new URLSearchParams(sent))).toEqual({ To: "+15550101234", Url: "https://x.co", TimeLimit: "600", From: "+15550100000" });
  await expect(dial(keys, "+15550101234", "https://x.co", answer({ code: 21219 }, 400))).rejects.toThrow("verified");
  await expect(dial(keys, "+15550101234", "https://x.co", answer({ code: 573002 }, 422))).rejects.toThrow("isn't verified there yet");
  await expect(dial(keys, "+15550101234", "https://x.co", answer({}, 500))).rejects.toThrow("couldn't start");
});

test("a call is over only when Twilio says so", async () => {
  expect((await readCall(keys, "CA1", answer({ status: "in-progress" }))).ended).toBe(false);
  expect(await readCall(keys, "CA1", answer({ status: "no-answer" }))).toEqual({ ended: true, noAnswer: "Nobody picked up.", seconds: 0 });
  expect((await readCall(keys, "CA1", answer({ status: "completed", duration: "130" }))).seconds).toBe(130);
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
  expect(await dial({ sid: "AC1", token: "t" }, "+12125550123", "https://x.co?call=1&long=1", trial)).toBe("CA9");
  expect(sent).toHaveLength(2);
  expect(Object.fromEntries(new URLSearchParams(sent[1]))).toEqual({ To: "+12125550123", Url: "https://x.co?call=1" }); // Also without the longer talk.
});

/** A pretend Twilio with free numbers in some area codes. */
function pretendNumbers(areas: string[], buy = 201) {
  const rented: Record<string, string>[] = [];
  const asked: string[] = [];
  const fetcher = (async (address: string, init: RequestInit = {}) => {
    const url = new URL(address);
    asked.push(`${init.method ?? "GET"} ${url.pathname.split("/AC1/")[1]}`);
    if (url.pathname.includes("AvailablePhoneNumbers")) {
      const area = url.searchParams.get("AreaCode") ?? areas[0];
      return Response.json({ available_phone_numbers: areas.includes(area) ? [{ phone_number: `+1${area}5550177` }] : [] });
    }
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    if (init.method === "POST") {
      if (buy >= 400) return Response.json({ code: 21404, message: "Trial accounts can have one number" }, { status: buy });
      const form = Object.fromEntries(new URLSearchParams(String(init.body)));
      rented.push({ sid: `PN${rented.length + 1}`, phone_number: form.PhoneNumber, friendly_name: form.FriendlyName, voice_url: form.VoiceUrl });
      return Response.json(rented.at(-1), { status: 201 });
    }
    return Response.json({ incoming_phone_numbers: rented.filter((item) => item.friendly_name === url.searchParams.get("FriendlyName")) });
  }) as unknown as typeof fetch;
  return { fetcher, rented, asked };
}

test("a number is rented once for each subscription, and given back", async () => {
  const twilio = pretendNumbers(["212"]);
  expect(await findNumber(keys, "415", twilio.fetcher)).toBeNull();
  const first = await rentNumber(keys, "relay-sub_1", "212", "https://x.co/number.xml", twilio.fetcher);
  expect(first).toEqual({ id: "PN1", number: "+12125550177" });
  expect(await rentNumber(keys, "relay-sub_1", "212", "https://x.co/number.xml", twilio.fetcher)).toEqual(first);
  expect(twilio.rented).toHaveLength(1);
  await releaseNumber(keys, "relay-sub_1", null, twilio.fetcher);
  expect(twilio.asked.at(-1)).toBe("DELETE IncomingPhoneNumbers/PN1.json");
});

test("a refused number is final, but a broken connection is tried again", async () => {
  const rent = (areas: string[], buy?: number) => rentNumber(keys, "relay-sub_1", "212", "https://x.co", pretendNumbers(areas, buy).fetcher);
  await expect(rent(["415"])).rejects.toBeInstanceOf(NoNumber);
  await expect(rent(["212"], 400)).rejects.toBeInstanceOf(NoNumber);
  await expect(rent(["212"], 503)).rejects.not.toBeInstanceOf(NoNumber);
  await expect(findNumber({}, "", fetch)).rejects.toBeInstanceOf(NoNumber);
});

test("a slow or failed AI answer is asked for again, and the first answer wins", async () => {
  const run = async (first: () => Promise<string>) => {
    let asked = 0;
    return [await quickest(() => (++asked === 1 ? first() : Promise.resolve("second")), 20), asked];
  };
  expect(await run(async () => "first")).toEqual(["first", 1]);
  expect(await run(() => new Promise(() => {}))).toEqual(["second", 2]);
  expect(await run(async () => { throw new Error("busy"); })).toEqual(["second", 2]);
  await expect(quickest(async () => { throw new Error("busy"); }, 20)).rejects.toThrow();
});

test("when Google's AI is busy on a call, another model answers", async () => {
  const asked: string[] = [];
  const busy = (async (url: string) => {
    asked.push(url.match(/models\/([^:]+)/)![1]);
    if (asked.length === 1) return new Response("busy", { status: 503 });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ words: "Tuesday works.", finished: false, notes: "unclear" }) }] } }] });
  }) as unknown as typeof fetch;
  expect((await nextWords({ gemini: "k" }, "Book a table", "Relay: Hi", false, busy)).words).toBe("Tuesday works.");
  expect(asked).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
});

test("calls through Twilio use the Google voice closest to the chosen one", () => {
  expect(phoneVoice(null)).toBe(PHONE_VOICE);
  expect(phoneVoice("Easton")).toBe("Google.en-US-Chirp3-HD-Puck");
  expect(phoneVoice('"/><Dial>')).toBe(PHONE_VOICE);
});
