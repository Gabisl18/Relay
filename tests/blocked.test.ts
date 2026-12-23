// Someone asked Relay not to call again.
import { expect, test, vi } from "vitest";
vi.mock("../supabase/functions/_shared/server", () => ({ aiKeys: () => ({ openai: "k" }), env: () => undefined, googleEmail: () => undefined, must: (result: { data: unknown }) => result.data }));
import { asksNotToCall } from "../supabase/functions/_shared/greeting";
import { saveLines } from "../supabase/functions/_shared/talking";
import { startCall } from "../supabase/functions/_shared/twilio-call";

const call = { call_id: "c1", user_id: "u1", mode: "real", phone_number: "+13105550123", transcript: "Relay: Hi.\nBusiness: Yes" };
function database(blocked: string[] = []) {
  const started: string[] = [];
  const step: any = { eq: () => step, then: (done: (value: unknown) => void) => done({ data: null, error: null }) };
  return { blocked, started, auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
    rpc: async (name: string) => { started.push(name); return { data: "ok", error: null }; },
    from: (table: string) => table === "blocked_numbers"
      ? { upsert: async ({ phone_number }: { phone_number: string }) => { blocked.push(phone_number); return { data: null, error: null }; },
          select: () => ({ eq: (_: string, number: string) => ({ maybeSingle: async () => ({ data: blocked.includes(number) ? { phone_number: number } : null, error: null }) }) }) }
      : { update: () => step } } as any;
}

test("only a clear request counts", () => {
  for (const yes of ["Please stop calling me", "Don't call me again.", "Do not call this number anymore", "Don\u2019t ever call me", "Never call here again", "Take me off your list", "Remove my number please", "Put me on your do not call list"]) expect(asksNotToCall(yes), yes).toBe(true);
  for (const no of ["Don't call before nine", "I'm not interested", "No thanks, bye", "Take me off hold", "You can call me again tomorrow", "Can you remove the onions?", "Stop by at seven", "Don't call me, email me"]) expect(asksNotToCall(no), no).toBe(false);
});

test("after that, no account can call the number, but practice calls still work", async () => {
  const db = database();
  await saveLines(db, call, [{ speaker: "Relay", words: "Should I stop calling?" }, { speaker: "Business", words: "Seven works." }]);
  expect(db.blocked).toEqual([]);
  await saveLines(db, call, [{ speaker: "Business", words: "And please don't call me again." }]);
  expect(db.blocked).toEqual([call.phone_number]);
  await expect(startCall(db, { ...call, user_id: "u2" }, "real")).rejects.toThrow("asked Relay not to call again");
  expect(db.started).toEqual([]);
  await startCall(db, call, "practice");
  await startCall(db, { ...call, phone_number: "+13105550199" }, "real");
  expect(db.started).toEqual(["start_call", "start_call"]);
});

test("a practice call never blocks a number", async () => {
  const db = database();
  await saveLines(db, { ...call, mode: "practice" }, [{ speaker: "Business", words: "Stop calling me!" }]);
  expect(db.blocked).toEqual([]);
});
