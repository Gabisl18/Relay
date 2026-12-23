// Stripe, in test mode only.
import Stripe from "npm:stripe@17";
import { UserError } from "./rules.ts";
import { env } from "./server.ts";

export function payments() {
  const key = env("STRIPE_SECRET_KEY");
  const site = env("SITE_URL")?.replace(/\/$/, "");
  if (!key || !site) throw new UserError("Payments aren't set up on this site yet.", 503);
  // This is a class project: refuse to take real money.
  if (!/^(sk|rk)_test_/.test(key)) throw new UserError("Payments only work in Stripe's test mode.", 503);
  return { stripe: new Stripe(key), site };
}

/** Ends a subscription now and returns its last payment. Asking again changes nothing. */
export async function endAndRefund(stripe: Stripe, id: string) {
  const subscription = await stripe.subscriptions.retrieve(id, { expand: ["latest_invoice"] });
  if (subscription.status !== "canceled") await stripe.subscriptions.cancel(id);
  const payment = (subscription.latest_invoice as Stripe.Invoice | null)?.payment_intent;
  if (payment) await stripe.refunds.create({ payment_intent: String(payment) }, { idempotencyKey: `refund-${id}` });
}
