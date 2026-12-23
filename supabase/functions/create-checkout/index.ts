// Opens a Stripe Checkout page for extra minutes.
import { payments } from "../_shared/payments.ts";
import { MINUTES_PACK } from "../_shared/rules.ts";
import { serveUser } from "../_shared/server.ts";

serveUser(async ({ user }) => {
  const { stripe, site } = payments();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    client_reference_id: user.id,
    customer_email: user.email,
    line_items: [{
      quantity: 1,
      price_data: { currency: "usd", unit_amount: MINUTES_PACK.amountCents, product_data: { name: MINUTES_PACK.name } },
    }],
    metadata: { minutes: String(MINUTES_PACK.minutes) },
    success_url: `${site}/plan?paid=1`,
    cancel_url: `${site}/plan`,
  });
  return { url: session.url };
});
