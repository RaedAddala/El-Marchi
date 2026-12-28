# `stripe`

Cards on Stripe's own page (Checkout Sessions). Stripe opens no accounts for businesses in Tunisia.

| Variable                | Where it is                                                                     |
| ----------------------- | ------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`     | Dashboard, Developers, API keys. One that starts with `sk_test_` moves no money |
| `STRIPE_WEBHOOK_SECRET` | Of the webhook endpoint, starts with `whsec_`                                   |

Make the endpoint for `https://<your store>/api/v1/payments/webhooks/stripe` with the event `checkout.session.completed`.

To try it on your own machine, `stripe listen --forward-to localhost:4200/api/v1/payments/webhooks/stripe` hands the messages on and prints a secret. The card `4242 4242 4242 4242` pays, `4000 0000 0000 0002` is refused.

- Currencies with three decimals, and ISK and UGX, are not offered: Stripe counts them in other units.
- Stripe refuses very small sums (0.50 EUR, for example). The order then stays unpaid and is given up.
- A page of Stripe's is open for at least 30 minutes, so an order may wait a little longer than `ORDER_UNPAID_EXPIRY_MINUTES`.
