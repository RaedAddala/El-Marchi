# Ways to pay

Each folder is one provider, turned on by its name in `PAYMENT_PROVIDERS`. The store offers those that support its currency.

| Folder                         | Where the money moves                                                       | Refunds      |
| ------------------------------ | --------------------------------------------------------------------------- | ------------ |
| [`manual`](manual/README.md)   | Cash on delivery, bank transfer                                             | by hand      |
| [`stripe`](stripe/README.md)   | Cards, on Stripe's page                                                     | by the store |
| [`konnect`](konnect/README.md) | Tunisian and foreign cards, e-DINAR and Konnect's wallet, on Konnect's page | by hand      |

## Adding one

1. Copy `konnect/`, the smallest that is online, and write `start`, `readWebhook` and `check` ([the interface](../payment-provider.ts)). `refund` only if the provider can.
2. Enter it in [`payment-methods.ts`](../payment-methods.ts) and its variables in `.env.example`.
3. Give it a name and a line of text in `libs/i18n/messages/web`: `payment.<id>` and `payment.<id>_text`.
4. Write a stand-in for its server in `apps/api/test/support/gateways.ts`, and add it to the list there. `payments.spec.ts` then holds it to the same rules as the others.

## The rules

- **A message is a hint, never a fact.** Whatever a webhook says, the store asks the provider with `check`, compares the amount, and only then calls an order paid. So a forged message changes nothing, and one that comes twice or too late does no harm.
- **The page a customer comes back to marks nothing as paid.** A webhook that got lost is made up for by a job that asks about every open payment, every five minutes.
- **Amounts are whole numbers in the smallest unit** of the currency. Where a provider counts in another unit, `supports` says no.
