# Payment flow and verification boundary

## Current checkout mode: direct UPI handoff

A merchant payment link builds a standard `upi://pay` URI using the merchant's configured UPI ID, display name, fixed INR amount and order reference. The checkout exposes that URI through an **Open UPI app** link and a QR code containing the same URI.

This is a direct handoff from the customer's device to a UPI app. If the customer authorizes a transfer, the transfer is addressed to the merchant's configured UPI ID. This platform does not act as a payment aggregator, collect or pool customer funds, hold funds, or settle funds.

The direct handoff does not tell this server whether the customer completed the transfer or whether the merchant received the credit. The order must remain pending.

## Verification boundary

The following are not settlement proof and must never mark an order as paid:

- returning to the website from a UPI app;
- a customer statement or screenshot;
- a browser redirect or app callback;
- a customer-entered transaction reference.

Without an authorized, independently verifiable bank or payment-provider source, the order remains pending.

## Requirements for a future provider integration

A future integration must use a provider/bank interface the merchant is authorized to use. Server-side verification must cover:

- provider signature against the raw webhook body;
- timestamp/replay protection and idempotency;
- merchant/account identity;
- provider order and payment identifiers;
- exact amount and currency;
- a final successful/captured/settled state as defined by that provider.

Only a verified server-side provider result may mark an order paid. Secrets must remain server-side and must never be committed or exposed to browser code. Provider onboarding and applicable payment-system rules must be completed by the eligible business representative before live use.

## Current implementation contract

- Direct UPI intent and matching QR are available for active merchant payment links.
- The test-order API remains a separate non-payment adapter and always reports `paymentInitiated: false`.
- Provider credentials saved in **Connect Merchant** are encrypted and remain pending until a provider-specific adapter is implemented and tested.
- No payment is automatically marked paid by a client-side action.
