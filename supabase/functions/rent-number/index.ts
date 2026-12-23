// A user's own Relay number, paid monthly: is it open, start paying, stop at the end of the month, or keep it.
// stripe-webhook gets the number after the payment.
import { payments } from "../_shared/payments.ts";
import { isOwner, NUMBER_PLAN, UserError } from "../_shared/rules.ts";
import { env, googleEmail, must, numbersLimit, serveUser, twilioKeys } from "../_shared/server.ts";
import { findNumber } from "../_shared/twilio.ts";

serveUser(async ({ user, db, body }) => {
  // A test card pays nothing, but Twilio charges for every number. So only approved accounts can get one for now.
  const open = numbersLimit() > 0 && isOwner(googleEmail(user), env("REAL_CALLER_EMAILS"));
  if (body.action === "check") return { open };

  const mine = must(await db.from("relay_numbers").select("subscription_id").eq("user_id", user.id).neq("status", "ended").maybeSingle());

  if (body.action === "start") {
    if (!open) throw new UserError("Relay numbers aren't open yet.", 403);
    if (mine) throw new UserError("You already have a Relay number.", 409);
    const area = typeof body.area === "string" ? body.area.trim() : "";
    if (area && !/^[2-9]\d\d$/.test(area)) throw new UserError("An area code has 3 digits, like 212.");
    const used = must(await db.from("relay_numbers").select("subscription_id").neq("status", "ended")) ?? [];
    if (used.length >= numbersLimit()) throw new UserError("All Relay numbers are taken right now. Try again later.", 409);
    const { stripe, site } = payments();
    // Look before they pay. The number itself is chosen after the payment.
    if (!await findNumber(twilioKeys(), area)) throw new UserError(area ? `There are no numbers with area code ${area} right now. Try another one, or leave it empty.` : "There are no numbers right now. Try again later.", 409);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: user.id,
      customer_email: user.email,
      line_items: [{
        quantity: 1,
        price_data: { currency: "usd", unit_amount: NUMBER_PLAN.amountCents, recurring: { interval: "month" }, product_data: { name: NUMBER_PLAN.name } },
      }],
      metadata: { item: "number", area },
      success_url: `${site}/credits?number=1`,
      cancel_url: `${site}/credits`,
    });
    return { url: session.url };
  }

  if (body.action !== "stop" && body.action !== "keep") throw new UserError("Choose check, start, stop or keep.");
  if (!mine) throw new UserError("You don't have a Relay number.", 404);
  const stop = body.action === "stop";
  const subscription = await payments().stripe.subscriptions.update(mine.subscription_id, { cancel_at_period_end: stop });
  const ends = stop ? new Date(subscription.current_period_end * 1000).toISOString() : null;
  must(await db.from("relay_numbers").update({ ends_at: ends }).eq("subscription_id", mine.subscription_id));
  return { ends_at: ends };
});
