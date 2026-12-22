// Opens a Stripe Checkout page for a pack of call credits.
import Stripe from "npm:stripe@17";
import { CREDIT_PACK, UserError } from "../_shared/rules.ts";
import { env, serveUser } from "../_shared/server.ts";

serveUser(async ({ user }) => {
  const key = env("STRIPE_SECRET_KEY");
  const site = env("SITE_URL")?.replace(/\/$/, "");
  if (!key || !site) throw new UserError("Payments aren't set up on this site yet.", 503);
  // This is a class project: refuse to take real money.
  if (!/^(sk|rk)_test_/.test(key)) throw new UserError("Payments only work in Stripe's test mode.", 503);

  const session = await new Stripe(key).checkout.sessions.create({
    mode: "payment",
    client_reference_id: user.id,
    customer_email: user.email,
    line_items: [{
      quantity: 1,
      price_data: { currency: "usd", unit_amount: CREDIT_PACK.amountCents, product_data: { name: CREDIT_PACK.name } },
    }],
    metadata: { credits: String(CREDIT_PACK.credits) },
    success_url: `${site}/credits?paid=1`,
    cancel_url: `${site}/credits`,
  });
  return { url: session.url };
});
