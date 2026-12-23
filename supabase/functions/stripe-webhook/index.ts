// Stripe calls this after a payment, and when a subscription changes or ends. The signature proves the message is from Stripe.
import Stripe from "npm:stripe@17";
import { endAndRefund } from "../_shared/payments.ts";
import { syncPlan } from "../_shared/plan.ts";
import { adminClient, env, must, numbersLimit, reply, twilioKeys } from "../_shared/server.ts";
import { NoNumber, releaseNumber, rentNumber } from "../_shared/twilio.ts";

/** Gets the number for a paid subscription. If there's no number to give, the user gets the money back. */
async function giveNumber(stripe: Stripe, session: Stripe.Checkout.Session) {
  const db = adminClient();
  const id = String(session.subscription);
  const claimed = must(await db.rpc("claim_relay_number", { p_subscription: id, p_user: session.client_reference_id, p_limit: numbersLimit() }));
  if (claimed === "done") return;
  if (claimed === "busy") throw new Error("Another request is getting this number."); // Stripe asks again later.
  if (claimed !== "ok") return await endAndRefund(stripe, id);
  try {
    const site = env("SITE_URL")?.replace(/\/$/, "");
    const rented = await rentNumber(twilioKeys(), `relay-${id}`, session.metadata?.area ?? "", `${site}/number.xml`);
    must(await db.from("relay_numbers").update({ status: "active", phone_number: rented.number, number_id: rented.id }).eq("subscription_id", id));
  } catch (error) {
    if (!(error instanceof NoNumber)) throw error;
    console.error(error.message);
    await endAndRefund(stripe, id);
    must(await db.from("relay_numbers").update({ status: "ended", refunded: true }).eq("subscription_id", id));
  }
}

/** Gives the number back to Twilio, so nobody pays for it anymore. */
async function endNumber(id: string) {
  const db = adminClient();
  const row = must(await db.from("relay_numbers").select("number_id, status").eq("subscription_id", id).maybeSingle());
  if (!row || row.status === "ended") return;
  await releaseNumber(twilioKeys(), `relay-${id}`, row.number_id);
  must(await db.from("relay_numbers").update({ status: "ended" }).eq("subscription_id", id));
}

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
      const minutes = Number(session.metadata?.minutes);
      const paid = session.payment_status === "paid" && session.client_reference_id;
      if (paid && session.mode === "subscription" && session.metadata?.item === "number") await giveNumber(stripe, session);
      else if (paid && session.mode === "subscription" && session.metadata?.item === "plan") await syncPlan(adminClient(), stripe, String(session.subscription));
      else if (paid && minutes > 0) {
        must(await adminClient().rpc("add_paid_minutes", {
          p_session: session.id,
          p_user: session.client_reference_id,
          p_minutes: minutes,
          p_amount: session.amount_total ?? 0,
        }));
      }
    }
    if (event.type === "invoice.paid") {
      // Newer versions of Stripe's messages keep the subscription in another place.
      const invoice = event.data.object as Stripe.Invoice & { parent?: { subscription_details?: { subscription?: string } } };
      const id = invoice.subscription ?? invoice.parent?.subscription_details?.subscription;
      if (id) await syncPlan(adminClient(), stripe, String(id));
    }
    if (event.type === "customer.subscription.updated") await syncPlan(adminClient(), stripe, event.data.object.id);
    if (event.type === "customer.subscription.deleted") {
      await endNumber(event.data.object.id);
      await syncPlan(adminClient(), stripe, event.data.object.id);
    }
    return reply({ received: true });
  } catch (error) {
    // An error status makes Stripe send the event again later.
    console.error(error);
    return reply({ error: "Could not save the payment" }, 500);
  }
});
