# `manual`

Payments that people handle themselves. No account and no keys are needed.

| Way to pay         | Offered                             | What happens                                                                                                                                                                                                          |
| ------------------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cash_on_delivery` | always                              | The order is `to_collect`, and `paid` once every parcel that was not cancelled is delivered                                                                                                                           |
| `bank_transfer`    | when `BANK_TRANSFER_DETAILS` is set | The order is `unpaid` and no shop can start on it. Staff confirm the money with `POST /api/v1/orders/{id}/confirm-payment`. After `BANK_TRANSFER_DAYS` (7) without it, the order is cancelled and the stock goes back |

`BANK_TRANSFER_DETAILS` is shown to the customer as it is, on the order and in its mail: the name of the account, the bank and the IBAN. The order keeps the details it was placed with.
