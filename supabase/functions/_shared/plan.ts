// Relay Plus. Stripe knows what was paid, and this copies it into the database.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type Stripe from "npm:stripe@17";
import { endAndRefund, payments } from "./payments.ts";
import { PLUS_PLAN } from "./rules.ts";
import { must } from "./server.ts";

/** Brings one subscription up to date. Asking again changes nothing. Subscriptions for a Relay number aren't plans. */
export async function syncPlan(db: SupabaseClient, stripe: Stripe, id: string): Promise<void> {
  const subscription = await stripe.subscriptions.retrieve(id, { expand: ["latest_invoice"] });
  const { item, user_id } = subscription.metadata;
  if (item !== "plan" || !user_id) return;
  if (subscription.status === "canceled") {
    must(await db.from("plans").update({ ended: true }).eq("subscription_id", id));
    return;
  }
  const invoice = subscription.latest_invoice as Stripe.Invoice | null;
  if (subscription.status === "active" && invoice?.status === "paid") {
    const added = must(await db.rpc("renew_plan", {
      p_invoice: invoice.id, p_subscription: id, p_user: user_id, p_minutes: PLUS_PLAN.minutes, p_amount: invoice.amount_paid,
      p_end: new Date(subscription.current_period_end * 1000).toISOString(),
    }));
    // They already pay for a plan, or the account is gone. Nobody pays for nothing.
    if (added === "other" || added === "gone") return await endAndRefund(stripe, id);
  }
  must(await db.from("plans").update({ cancels: subscription.cancel_at_period_end }).eq("subscription_id", id));
}

/** Asks Stripe about a plan whose month is over, in case its message hasn't arrived. A problem there never stops a call. */
export async function freshenPlan(db: SupabaseClient, userId: string): Promise<void> {
  const plan = must(await db.from("plans").select("subscription_id, period_end, ended").eq("user_id", userId).maybeSingle());
  if (!plan || plan.ended || Date.parse(plan.period_end) > Date.now()) return;
  try {
    await syncPlan(db, payments().stripe, plan.subscription_id);
  } catch (error) {
    console.error("Plan", error instanceof Error ? error.message : "");
  }
}
