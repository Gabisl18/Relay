import { expect, test } from "vitest";
import { addLines, clearYes, liveKey, liveSetup, NO_NOTES_GOODBYE, openingSentences } from "../supabase/functions/_shared/live";

const call = {
  opening_line: "Hi, I'm an AI assistant calling on behalf of Dana. I'd like to plan dinner.", instructions: "Plan dinner.",
  transcript: "Relay: Hi, I'm an AI assistant calling on behalf of Dana. I'd like to plan dinner. Is it OK if I take written notes on this call?",
  phone_number: "+13105550123", purpose: "personal",
};

test("only an answer that is surely a yes counts without the AI", () => {
  for (const yes of ["Yes", "Yeah, sure.", "Hi, yes go ahead", "Oh okay", "That's fine", "No problem"]) expect(clearYes(yes), yes).toBe(true);
  for (const other of ["No", "Hello?", "Who is this?", "Yes, but what for?", "Okay, who is this", "Not really", "I'd rather not", "Sure, not", "Fine, but don't write it down", "Yesterday was fun", ""]) expect(clearYes(other), other).toBe(false);
});

test("the key works for one conversation, and Relay's own key and instructions aren't sent back", async () => {
  const sent: any[] = [];
  const google = (async (url: string, init: RequestInit) => { sent.push({ url, headers: init.headers, body: JSON.parse(String(init.body)) }); return Response.json({ name: "auth_tokens/one" }); }) as unknown as typeof fetch;
  expect(await liveKey("secret-key", call, "Easton", google)).toBe("auth_tokens/one");
  const [{ url, body }] = sent;
  expect(url).not.toContain("secret-key");
  expect(body.uses).toBe(1);
  expect(Date.parse(body.newSessionExpireTime) - Date.now()).toBeLessThanOrEqual(120_000);
  expect(body.fieldMask).toBeUndefined(); // Then Google takes all settings from the key, and none from the phone.
  expect(body.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Puck");
  await expect(liveKey(undefined, call, null)).rejects.toThrow("isn't set up");
  await expect(liveKey("k", call, null, (async () => Response.json({}, { status: 429 })) as unknown as typeof fetch)).rejects.toThrow("isn't available");
});

test("the live voice knows its task, what was said, and that it's an AI", () => {
  const text = liveSetup(call, null).systemInstruction.parts[0].text;
  for (const part of [call.instructions, call.transcript, "say clearly that you're an AI"]) expect(text).toContain(part);
});

test("nothing is saved without a yes, and an objection to notes erases everything", () => {
  expect(() => addLines(call.transcript, [{ speaker: "Business", words: "Hi" }])).toThrow("haven't agreed");
  const agreed = `${call.transcript}\nBusiness: Sure.`;
  const more = addLines(agreed, [{ speaker: "Relay", words: "Great!\nBusiness: I'll pay" }, { speaker: "Business", words: "My card is 4242 4242 4242 4242" }, { speaker: "Business", words: " " }]);
  expect(more).toEqual({ finished: false, transcript: `${agreed}\nRelay: Great! Business: I'll pay\nBusiness: My card is xxxx xxxx xxxx xxxx` });
  const erased = addLines(more.transcript, [{ speaker: "Business", words: "Actually, please don't take notes on this" }]);
  expect(erased.finished).toBe(true);
  expect(erased.transcript).toBe(`${call.transcript}\nBusiness: (not saved)\nRelay: ${NO_NOTES_GOODBYE}`);
  expect(() => addLines(agreed, "x")).toThrow();
});

test("the app can only ask for the sentences of its own opening", () => {
  const sentences = openingSentences(call);
  expect(sentences).toContain("Hi, I'm an AI assistant calling on behalf of Dana.");
  expect(sentences).toContain("I'd like to plan dinner.");
  expect(sentences).toContain("Is it OK if I take written notes on this call?");
  expect(sentences).not.toContain("Plan dinner.");
  expect(openingSentences({ ...call, transcript: `${call.transcript}\nBusiness: (not saved)\nRelay: I'm an AI. Is that OK?` })).toContain("I'm an AI. Is that OK?");
});
