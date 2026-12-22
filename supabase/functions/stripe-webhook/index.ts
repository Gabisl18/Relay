// Stripe calls this after a payment. The signature proves the message is from Stripe.
import Stripe from "npm:stripe@17";
import { adminClient, env, must, reply } from "../_shared/server.ts";

Deno.serve(async (request) => {
  const key = env("STRIPE_SECRET_KEY");
  const webhookSecret = env("STRIPE_WEBHOOK_SECRET");
  if (!key || !webhookSecret) return reply({ error: "Payments aren't set up yet" }, 503);
  const stripe = new Stripe(key);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await request.text(),
      request.headers.get("Stripe-Signature") ?? "",
      webhookSecret,
    );
  } catch {
    return reply({ error: "Bad signature" }, 400);
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const credits = Number(session.metadata?.credits);
      if (session.payment_status === "paid" && session.client_reference_id && credits > 0) {
        must(await adminClient().rpc("add_paid_credits", {
          p_session: session.id,
          p_user: session.client_reference_id,
          p_credits: credits,
          p_amount: session.amount_total ?? 0,
        }));
      }
    }
    return reply({ received: true });
  } catch (error) {
    // An error status makes Stripe send the event again later.
    console.error(error);
    return reply({ error: "Could not save the payment" }, 500);
  }
});
