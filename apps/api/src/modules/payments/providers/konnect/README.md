# `konnect`

Tunisian and foreign cards, e-DINAR and Konnect's wallet, on the page of [Konnect](https://konnect.network). For TND, EUR and USD.

**Not tried against Konnect itself yet.** It is built from their documentation (read on 2026-12-28) and tested with their documented answers. Before taking money, open an account in their sandbox and buy something with it.

| Variable            | Where it is                                                                    |
| ------------------- | ------------------------------------------------------------------------------ |
| `KONNECT_API_KEY`   | Dashboard, your organisation. Shown once                                       |
| `KONNECT_WALLET_ID` | Dashboard, the wallet that receives the money                                  |
| `KONNECT_API_URL`   | The live one by default. Sandbox: `https://api.sandbox.konnect.network/api/v2` |

The address for messages goes along with each payment, so there is nothing to enter at Konnect. It has to be reachable from the internet: on your own machine, the job that asks every five minutes finds the payment instead.

- Messages have no signature. That is fine: the store believes none of them and asks Konnect.
- Konnect has no call for refunds. They wait in `GET /api/v1/refunds?status=by_hand` until somebody has sent the money and says so.
- Sums in EUR and USD are converted to TND by Konnect.
