import { afterEach, expect, test, vi } from "vitest";

const secrets: Record<string, string> = { REAL_CALLS_PER_DAY: "20", SUPABASE_URL: "https://x.co" };
vi.mock("../supabase/functions/_shared/server.ts", () => ({
  env: (name: string) => secrets[name],
  must: (result: { data: unknown; error: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); return result.data; },
  realCallNumber: (call: { phone_number: string }) => call.phone_number,
  twilioKeys: () => ({ sid: "AC1", token: "t" }),
}));
vi.mock("../supabase/functions/_shared/blocked.ts", () => ({ checkNotBlocked: async () => {} }));
vi.mock("../supabase/functions/_shared/own-voice.ts", () => ({ chooseOwnVoice: async () => {} }));
const { startTwilioCall } = await import("../supabase/functions/_shared/twilio-call.ts");
afterEach(() => vi.unstubAllGlobals());

const call = { call_id: "c1", user_id: "u1", phone_number: "+12125550123", status: "planned" };

/** A pretend database that counts calls, like claim_phone_call does. */
function pretendDatabase() {
  const log = [{ log_id: 1, user_id: "u1", phone_number: "+13105550199" }, { log_id: 2, user_id: "u2", phone_number: "+12125550123" }];
  const failed: string[] = [];
  const from = (table: string) => {
    const wanted: [string, unknown][] = [];
    let remove = false;
    const rows = () => (table === "phone_call_log" ? log : []).filter((row) => wanted.every(([name, value]) => row[name as keyof typeof row] === value));
    const query = {
      select: () => query, update: () => query, limit: () => query, order: () => query,
      delete: () => { remove = true; return query; },
      eq: (name: string, value: unknown) => { wanted.push([name, value]); return query; },
      maybeSingle: async () => ({ data: rows().at(-1) ?? null, error: null }),
      then: (done: (result: object) => void) => { if (remove) for (const row of rows()) log.splice(log.indexOf(row), 1); done({ data: null, error: null }); },
    };
    return query;
  };
  const rpc = async (name: string, values: Record<string, string>) => {
    if (name === "claim_phone_call") log.push({ log_id: log.length + 1, user_id: values.p_user, phone_number: values.p_number });
    if (name === "fail_call") failed.push(values.p_error);
    return { data: "ok", error: null };
  };
  return { db: { from, rpc } as never, failed, counted: () => log.map((row) => row.log_id) };
}
const twilioSays = (reply: object, status: number) => vi.stubGlobal("fetch", async () => Response.json(reply, { status }));

test("a call that Twilio refuses doesn't use up the daily limit", async () => {
  const { db, failed, counted } = pretendDatabase();
  twilioSays({ code: 573002, message: "Please add the number as a verified recipient." }, 422);
  await expect(startTwilioCall(db, call, "dana@example.com", false)).rejects.toThrow("verified in Twilio");
  expect(failed).toEqual([expect.stringContaining("No minutes were used.")]);
  expect(counted()).toEqual([1, 2]); // Only its own count is gone.
});

test("a call that started counts, and so does one that may have started", async () => {
  const started = pretendDatabase();
  twilioSays({ sid: "CA1" }, 201);
  await startTwilioCall(started.db, call, "dana@example.com", false);
  expect(started.counted()).toEqual([1, 2, 3]);

  const unsure = pretendDatabase();
  twilioSays({}, 500);
  await expect(startTwilioCall(unsure.db, call, "dana@example.com", false)).rejects.toThrow("couldn't start");
  expect(unsure.counted()).toEqual([1, 2, 3]);
});
