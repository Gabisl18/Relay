import { expect, test } from "vitest";
import { pickVoices, readTranscript } from "../lib/transcript";

test("each line of a transcript belongs to the right speaker", () => {
  expect(readTranscript("Relay: Hi: it's me.\n\nBusiness: Hello.\nno label")).toEqual([
    { speaker: "Relay", words: "Hi: it's me." },
    { speaker: "Business", words: "Hello." },
    { speaker: "Business", words: "no label" },
  ]);
});

test("the two people get different English voices, from this device when possible", () => {
  const voice = (name: string, lang: string, localService: boolean) => ({ name, lang, localService });
  const [online, french, david, zira] = [voice("Online", "en-US", false), voice("Paul", "fr-FR", true), voice("David", "en-US", true), voice("Zira", "en-US", true)];
  expect(pickVoices([online, french, david, zira])).toEqual({ Relay: zira, Business: david });
  const joke = voice("Bad News", "en-US", true);
  expect(pickVoices([joke, david, zira])).toEqual({ Relay: zira, Business: david });
  expect(pickVoices([online, french])).toEqual({ Relay: online, Business: online });
  expect(pickVoices([])).toEqual({ Relay: undefined, Business: undefined });
});
