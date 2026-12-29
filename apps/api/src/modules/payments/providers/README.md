# Ways to pay

Each folder is one provider, turned on by its name in `PAYMENT_PROVIDERS`. The store offers those that support its currency.

| Folder                         | Where the money moves                                                       | Refunds      |
| ------------------------------ | --------------------------------------------------------------------------- | ------------ |
| [`manual`](manual/README.md)   | Cash on delivery, bank transfer                                             | by hand      |
| [`stripe`](stripe/README.md)   | Cards, on Stripe's page                                                     | by the store |
| [`konnect`](konnect/README.md) | Tunisian and foreign cards, e-DINAR and Konnect's wallet, on Konnect's page | by hand      |

## Adding one

1. Copy `konnect/`, the smallest that is online, rename what is in it, and write `start`, `readWebhook` and `check` ([the interface](../payment-provider.ts)). `refund` only if the provider can. Its README says which variables it needs and where to find them; add a row to the table above.
2. In [`payment-methods.ts`](../payment-methods.ts), add it to `ADAPTERS` under its `id`. That is also its name in `PAYMENT_PROVIDERS`.
3. Add its variables to `.env.example`, and `payment.<id>` (its name) and `payment.<id>_text` (one line for the customer) to every language in `libs/i18n/messages/web`.
4. In `apps/api/test/support/gateways.ts`, write a stand-in for its server and add it to `GATEWAYS`. `payments.spec.ts` then holds it to the same rules as the others: its tests appear as "with `<id>`".

## The rules

- **A message is a hint, never a fact.** Whatever a webhook says, the store asks the provider with `check`, compares the amount, and only then calls an order paid.
- **The page a customer comes back to marks nothing as paid.** A job asks about every open payment every five minutes, in case a webhook got lost.
- **Amounts are whole numbers in the smallest unit** of the currency. Where a provider counts in another unit, `supports` says no.
