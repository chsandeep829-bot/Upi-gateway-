# Payment flow and verification boundary

## Current checkout mode: direct UPI handoff

A merchant payment link builds a standard `upi://pay` URI using the merchant's configured UPI ID, display name, fixed INR amount and order reference. The checkout exposes that URI through an **Open UPI app** link and a QR code containing the same URI.

This is a direct handoff from the customer's device to a UPI app. If the customer authorizes a transfer, the transfer is addressed to the merchant's configured UPI ID. This platform does not act as a payment aggregator, collect or pool customer funds, hold funds, or settle funds.

The direct handoff is **not** a bank or payment-provider integration. It does not tell this server whether the customer completed the transfer or whether the merchant received the credit.

## Verification boundary

The following are not settlement proof and must never mark an order as paid:

- returning to the website from a UPI app;
- a customer statement or screenshot;
- a browser redirect or app callback;
- an SMS or Android notification;
- an amount-only or time-window notification match.

Without an authorized, independently verifiable bank or payment-provider source, the order must remain pending. Notification matches are informational and provisional only. The status API must keep `settlement_confirmed: false`.

## Requirements for a future provider integration

A future integration must use a provider/bank interface the merchant is authorized to use. Server-side verification must cover:

- provider signature against the raw webhook body;
- timestamp/replay protection and idempotency;
- merchant/account identity;
- provider order and payment identifiers;
- exact amount and currency;
- a final successful/captured/settled state as defined by that provider.

Only a verified server-side provider result may mark an order paid. Secrets must remain in server-side environment secrets and must never be committed or exposed to browser code. Provider onboarding and any applicable payment-system rules must be completed by the eligible business representative before live use.

## Manual test checklist

1. Configure a merchant-owned UPI ID and verify the payee details independently.
2. Create a low-value test link only when the account holder explicitly intends to make a real transfer; otherwise inspect the URI/QR without authorizing payment.
3. Confirm the URI contains the configured payee, fixed amount, INR currency and unique order reference.
4. Confirm expired and cancelled links do not show a payment action.
5. Confirm an app return, screenshot or notification leaves the order unverified.
6. Confirm the receiving bank/provider record independently before the merchant records a real payment as received.

## Current implementation contract

- Direct UPI intent and matching QR are available for active merchant payment links.
- The test-order API remains a separate non-payment adapter and always reports `paymentInitiated: false`.
- Notification events are metadata-only; notification content and amounts are not uploaded by the Android listener.
- `settlement_confirmed` remains false because no authoritative provider/bank verification integration is enabled.
