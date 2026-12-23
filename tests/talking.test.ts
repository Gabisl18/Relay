// What happens to the words of a real call when the live voice starts and stops.
import { expect, test, vi } from "vitest";
vi.mock("../supabase/functions/_shared/server", () => ({ aiKeys: () => ({ openai: "k" }), must: (result: { data: unknown }) => result.data, env: () => undefined }));
import { sayOnCall } from "../supabase/functions/_shared/talking";

const opening = "Relay: Hi, I'm an AI. Is it OK if I take written notes on this call?";
const call = { call_id: "1", status: "calling", mode: "real", opening_line: "Hi, I'm an AI.", instructions: "x", purpose: "appointment", phone_number: "+13105550123", transcript: opening };
function database() {
  const saved: string[] = [];
  const step: any = { eq: () => step, then: (done: (value: unknown) => void) => done({ data: null, error: null }) };
  return { saved, db: { from: () => ({ update: ({ transcript }: { transcript: string }) => { saved.push(transcript); return step; } }) } as any };
}
const ai = (answer: object) => vi.stubGlobal("fetch", async () => Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] }));

test("after a yes the live voice answers, so Relay's own words are left out", async () => {
  const { db, saved } = database();
  vi.stubGlobal("fetch", async () => { throw new Error("The AI isn't needed for a clear yes."); });
  expect(await sayOnCall(db, call, "Yes, sure", true)).toEqual({ transcript: `${opening}\nBusiness: Yes, sure`, words: "", finished: false });
  ai({ notes: "yes", words: "Great, thanks.", finished: false });
  expect(await sayOnCall(db, call, "I suppose you could", true)).toMatchObject({ transcript: `${opening}\nBusiness: I suppose you could`, words: "" });
  expect(await sayOnCall(db, call, "I suppose you could")).toMatchObject({ words: "Great, thanks." });
  expect(saved).toHaveLength(3);
});

test("words the live voice couldn't answer are saved once", async () => {
  const { db, saved } = database();
  ai({ notes: "yes", words: "Seven it is.", finished: false });
  const long = `${opening}\nBusiness: Yes${"\nRelay: Okay.\nBusiness: And?".repeat(12)}`;
  expect(await sayOnCall(db, { ...call, transcript: `${long}\nRelay: Hm.\nBusiness: Seven works` }, "Seven works", true)).toMatchObject({ words: "Seven it is.", finished: false });
  expect(saved[0].match(/Seven works/g)).toHaveLength(1);
});
