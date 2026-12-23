// Relay Plus: what Stripe says, and what the database is told.
import { expect, test, vi } from "vitest";
const ended = vi.hoisted(() => [] as string[]);
vi.mock("../supabase/functions/_shared/server", () => ({ must: (result: { data: unknown }) => result.data }));
vi.mock("../supabase/functions/_shared/payments", () => ({ endAndRefund: async (_: unknown, id: string) => void ended.push(id), payments: () => { throw new Error("offline"); } }));
import { freshenPlan, syncPlan } from "../supabase/functions/_shared/plan";
import { minutesOf } from "../supabase/functions/_shared/rules";

const paid = { status: "active", metadata: { item: "plan", user_id: "u1" }, cancel_at_period_end: false, current_period_end: 1_800_000_000, latest_invoice: { id: "in_1", status: "paid", amount_paid: 999 } };
const stripe = (subscription: object) => ({ subscriptions: { retrieve: async () => ({ ...paid, ...subscription }) } }) as any;
function database(answer = "ok", plan: object | null = null) {
  const done: unknown[] = [];
  const db = { rpc: async (name: string, values: object) => { done.push([name, values]); return { data: answer }; },
    from: () => ({ update: (values: object) => ({ eq: async () => { done.push(values); return { data: null }; } }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: plan }) }) }) }) } as any;
  return { db, done };
}

test("a paid month adds 100 minutes, whatever the browser sent", async () => {
  const { db, done } = database();
  await syncPlan(db, stripe({}), "sub_1");
  expect(done).toEqual([["renew_plan", { p_invoice: "in_1", p_subscription: "sub_1", p_user: "u1", p_minutes: 100, p_amount: 999, p_end: "2027-01-15T08:00:00.000Z" }], { cancels: false }]);
});

test("nothing is added for an unpaid month, an ended plan or another subscription", async () => {
  for (const [change, expected] of [
    [{ latest_invoice: { ...paid.latest_invoice, status: "open" } }, [{ cancels: false }]],
    [{ status: "past_due" }, [{ cancels: false }]],
    [{ status: "canceled" }, [{ ended: true }]],
    [{ metadata: {} }, []],
  ] as const) {
    const { db, done } = database();
    await syncPlan(db, stripe(change), "sub_1");
    expect(done).toEqual(expected);
  }
});

test("a second plan, or one for a deleted account, is ended and paid back", async () => {
  for (const answer of ["other", "gone"]) await syncPlan(database(answer).db, stripe({}), `sub_${answer}`);
  expect(ended).toEqual(["sub_other", "sub_gone"]);
});

test("a problem at Stripe doesn't stop a call", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  await freshenPlan(database("ok", { subscription_id: "sub_1", ended: false, period_end: "2020-01-01T00:00:00Z" }).db, "u1");
  expect(quiet).toHaveBeenCalledOnce();
  quiet.mockRestore();
});

test("a call uses whole minutes, from 1 to 10", () => {
  expect([0, 1, 60, 61, 130, 600, 615].map(minutesOf)).toEqual([1, 1, 1, 2, 3, 10, 10]);
});
