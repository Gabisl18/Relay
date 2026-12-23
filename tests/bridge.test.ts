// The parts of the sound bridge that need no connection. bridge/test/call.mjs runs whole pretend calls.
import { expect, test } from "vitest";
import { LiveTalk, type Said } from "../bridge/src/live-talk";
import { fromBase64, fromPhone, PhoneSound, toBase64, toPhone } from "../bridge/src/sound";

const samples = (bytes: Uint8Array) => Array.from({ length: bytes.length / 2 }, (_, i) => new DataView(bytes.buffer, bytes.byteOffset).getInt16(i * 2, true));
const tone = (hertz: number, ms: number) => {
  const view = new DataView(new ArrayBuffer(ms * 48));
  for (let i = 0; i < ms * 24; i++) view.setInt16(i * 2, Math.round(10_000 * Math.sin((2 * Math.PI * hertz * i) / 24_000)), true);
  return new Uint8Array(view.buffer);
};
const loudness = (values: number[]) => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);

test("every phone sound survives the trip there and back", () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  const back = samples(fromPhone(all)).map(toPhone);
  back.forEach((byte, i) => expect(byte, `byte ${i}`).toBe(i === 0x7f ? 0xff : i)); // 0x7f and 0xff are both silence.
  expect(samples(fromPhone(Uint8Array.of(0x00, 0x80, 0xff)))).toEqual([-32124, 32124, 0]);
  expect([...fromBase64(toBase64(all))]).toEqual([...all]);
});

test("speech keeps its loudness, high whistles are removed, and pieces of any size fit together", () => {
  const change = (sound: Uint8Array, size: number) => {
    const phone = new PhoneSound();
    const parts: number[] = [];
    for (let at = 0; at < sound.length; at += size) parts.push(...phone.add(sound.slice(at, at + size)));
    return [...parts, ...phone.end()];
  };
  const whole = change(tone(1_000, 200), 1e9);
  expect(whole.length).toBe(1_600);
  expect(change(tone(1_000, 200), 777)).toEqual(whole);
  const heard = (sound: number[]) => loudness(samples(fromPhone(Uint8Array.from(sound))).slice(100, -100));
  expect(heard(whole) / (10_000 / Math.SQRT2)).toBeCloseTo(1, 1);
  expect(heard(change(tone(6_000, 200), 960))).toBeLessThan(100); // Without the filter, this would be a loud 2,000 Hz whistle.
});

function talk(began = 0) {
  const sent: any[] = [];
  const saved: Said[] = [];
  const voice = { until: 0, stopped: 0, say() {}, endTurn() {}, playing: () => now < voice.until, stop() { voice.stopped++; voice.until = 0; } };
  let now = 0;
  const live = new LiveTalk((message) => sent.push(message), voice, 0, began, "Yes", (line) => saved.push(line));
  const google = (content: object) => live.read({ serverContent: content }, now);
  return {
    sent, saved, voice, live, google,
    speak: (words: string, ms = 100) => { google({ modelTurn: { parts: [{ inlineData: { data: toBase64(tone(400, 20)) } }] }, outputTranscription: { text: words } }); voice.until = now + ms; google({ turnComplete: true }); },
    hear: (text: string) => google({ inputTranscription: { text } }),
    /** Lets time pass, and returns how it ended and when. */
    pass: (ms: number) => { for (const end = now + ms; now < end;) { now += 100; const over = live.tick(now); if (over) return { ...over, at: now }; } return null; },
  };
}
const told = (sent: any[]) => sent.flatMap((message) => message.clientContent?.turns[0].parts[0].text ?? []);

test("when nobody talks, Relay asks once and then says goodbye", () => {
  const { speak, pass, sent, google } = talk();
  speak("Is seven OK?");
  expect(pass(12_300)).toBeNull();
  expect(told(sent).at(-1)).toContain("Ask once if they are still there");
  speak("Are you still there?");
  pass(12_300);
  expect(told(sent).at(-1)).toContain("hang up now");
  google({ waitingForInput: true });
  speak("I can't hear anyone, sorry.");
  expect(pass(2_000)).toMatchObject({ over: true, why: "goodbye" });
});

test("a request to stop ends the call, also when Relay forgets to say goodbye", () => {
  const { speak, hear, pass } = talk();
  speak("Is seven OK?");
  pass(1_500);
  hear("Please stop calling me.");
  speak("I'm so sorry. I won't.");
  expect(pass(2_000)).toMatchObject({ over: true, why: "goodbye" });
});

test('a "wait" after the goodbye keeps the call going, and a "thanks, bye" does not', () => {
  const first = talk();
  first.speak("Thank you. Goodbye.", 2_000);
  first.pass(1_200);
  first.hear("Wait, for how many?");
  expect(first.voice.stopped).toBe(1);
  expect(first.pass(3_000)).toBeNull();
  const second = talk();
  second.speak("Thank you. Goodbye.", 2_000);
  second.pass(1_200);
  second.hear("Thanks, bye.");
  expect(second.pass(3_000)).toMatchObject({ over: true, why: "goodbye" });
});

test("the call ends before Twilio cuts it off, even if they keep talking", () => {
  const { speak, hear, pass, sent } = talk(-540_000);
  let over = null;
  for (let i = 0; i < 40 && !over; i++) { hear("And another thing."); speak("I see."); over = pass(2_000); }
  expect(told(sent).filter((words) => words.includes("almost up"))).toHaveLength(1);
  expect(over).toMatchObject({ over: true, why: "10 minutes", at: 50_000 });
});
