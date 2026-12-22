import { expect, test } from "vitest";
import { voiceOf } from "../supabase/functions/_shared/voice";

const line = { speaker: "Relay" as const, words: "Hello <laugh> there" };
const google = (body: unknown, status = 200) => {
  const sent: any[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { fetcher, sent };
};

test("a line becomes sound, each speaker has a voice, and Google isn't asked to keep it", async () => {
  const { fetcher, sent } = google({ steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "audio", data: "UklG" }] }] });
  expect(await voiceOf("secret-key", line, fetcher)).toBe("UklG");
  await voiceOf("secret-key", { ...line, speaker: "Business" }, fetcher);
  expect(sent[0].body.store).toBe(false);
  expect(sent[0].body.input[0].content[0].text).not.toMatch(/[<>]/);
  expect(sent[0].url).not.toContain("secret-key");
  const voices = sent.map((request) => request.body.generation_config.speech_config[0].voice);
  expect(voices[0]).not.toBe(voices[1]);
});

test("no key, a refusal and an empty answer are all errors, so the browser's voice can take over", async () => {
  await expect(voiceOf(undefined, line)).rejects.toThrow("aren't set up");
  await expect(voiceOf("k", line, google({}, 429).fetcher)).rejects.toThrow("isn't available");
  await expect(voiceOf("k", line, google({ steps: [] }).fetcher)).rejects.toThrow("isn't available");
});
