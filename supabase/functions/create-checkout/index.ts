// Opens a Stripe Checkout page for a pack of call credits.
import { payments } from "../_shared/payments.ts";
import { CREDIT_PACK } from "../_shared/rules.ts";
import { serveUser } from "../_shared/server.ts";

serveUser(async ({ user }) => {
  const { stripe, site } = payments();
  const session = await stripe.checkout.sessions.create({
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
