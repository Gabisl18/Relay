// Relay Plus: is it open, start paying, stop at the end of the month, or keep it. stripe-webhook adds the minutes after each payment.
import { payments } from "../_shared/payments.ts";
import { freshenPlan } from "../_shared/plan.ts";
import { isOwner, PLUS_PLAN, UserError } from "../_shared/rules.ts";
import { env, googleEmail, must, serveUser } from "../_shared/server.ts";

serveUser(async ({ user, db, body }) => {
  // A test card pays nothing, but Twilio charges for every call. So only approved accounts can join for now.
  const open = isOwner(googleEmail(user), env("REAL_CALLER_EMAILS"));
  await freshenPlan(db, user.id);
  if (body.action === "check") return { open };

  const mine = must(await db.from("plans").select("subscription_id").eq("user_id", user.id).eq("ended", false).maybeSingle());
  if (body.action === "start") {
    if (!open) throw new UserError("Relay Plus isn't open yet.", 403);
    if (mine) throw new UserError("You already have Relay Plus.", 409);
    const { stripe, site } = payments();
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: user.id,
      customer_email: user.email,
      line_items: [{
        quantity: 1,
        price_data: { currency: "usd", unit_amount: PLUS_PLAN.amountCents, recurring: { interval: "month" }, product_data: { name: PLUS_PLAN.name } },
      }],
      metadata: { item: "plan" },
      subscription_data: { metadata: { item: "plan", user_id: user.id } },
      success_url: `${site}/plan?paid=1`,
      cancel_url: `${site}/plan`,
    });
    return { url: session.url };
  }

  if (body.action !== "stop" && body.action !== "keep") throw new UserError("Choose check, start, stop or keep.");
  if (!mine) throw new UserError("You don't have Relay Plus.", 404);
  const cancels = body.action === "stop";
  await payments().stripe.subscriptions.update(mine.subscription_id, { cancel_at_period_end: cancels });
  must(await db.from("plans").update({ cancels }).eq("subscription_id", mine.subscription_id));
  return { cancels };
});
