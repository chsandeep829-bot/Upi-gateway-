# UPI Gateway — checkout and payment confirmation

## Current checkout behaviour

The merchant dashboard saves a merchant-owned UPI ID. Checkout creates a UPI intent/QR containing the merchant VPA, fixed INR amount and unique order reference. The customer completes the transfer in their chosen UPI app.

This is a direct UPI handoff, not a bank-side collect API. Displaying the QR, opening an app, returning to the website or showing a screenshot is not proof of settlement.

## Payment confirmation status

The Android notification forwarder has been removed. There is no notification-based payment acceptance or notification-derived order status.

The generic signed webhook endpoint at POST /api/webhooks/payments is a review-only intake. It validates the configured HMAC signature and checks provider/account/order/amount fields, but it does not independently query a bank or mark an order paid.

Automatic payment confirmation requires an authorized bank/acquirer/PSP integration for the merchant's actual payment flow:
1. Receive the provider's authenticated callback, or query its official transaction-status endpoint.
2. Validate the provider's signature and replay protections.
3. Match the provider merchant account, merchant VPA, order reference, amount and INR currency.
4. Persist the provider transaction reference idempotently.
5. Mark the order paid only after an authoritative successful result.
6. Deliver the merchant's outbound webhook after the verified state is committed.

A UPI payment made directly to an arbitrary VPA cannot be verified by polling a generic bank API unless the bank/PSP has explicitly onboarded that VPA and exposes the relevant transaction feed/status API to this application.

## Public API status

POST /api/v1/orders and GET /api/v1/orders?id=... are test-only. The live order API creates a UPI intent checkout handoff and returns a pending order; it does not collect or confirm funds.

## Secrets

Keep all provider credentials and webhook secrets server-side. Never collect or store a customer's UPI PIN, MPIN, OTP or banking password. Use only the bank/PSP's official production documentation and approved merchant integration.
