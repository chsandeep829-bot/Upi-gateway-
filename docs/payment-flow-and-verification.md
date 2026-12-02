# Payment flow and verification boundary

## Current mode

This repository currently has **no payment-provider integration**. The checkout page displays merchant-provided UPI details and a requested amount. Its UPI action is a preview only: it does not create a UPI transaction, launch a UPI app, collect funds, or verify settlement.

The sandbox QR is an application-specific reference code, not a UPI QR code.

## What a providerless UPI flow can and cannot do

A UPI deep link or QR can hand a payment request to a UPI app, but that handoff is not proof that the payment completed or that the merchant received the funds. A return to the website, customer assertion, screenshot, or notification-listener event must never change an order to verified/paid.

Without an authorized, independently verifiable bank or payment source, this app must leave the order pending. Notification matches remain provisional.

## Safe verification requirements for a future integration

A future integration must be implemented against the merchant's authorized provider or bank interface and must verify, server-side:

- provider signature against the raw webhook body;
- timestamp/replay protection and idempotency;
- merchant/account identity;
- provider order and payment identifiers;
- exact amount and currency;
- a final successful/captured/settled state as defined by that provider.

Only that verified server-side result may mark an order paid. Secrets must remain in server-side environment secrets and must never be committed or exposed to browser code.

## Current UI contract

- Checkout is labelled **TEST MODE**.
- The UPI button is explicitly a preview.
- The sandbox QR is not a payment QR.
- Notification matches are displayed as unverified.
- `settlement_confirmed` remains false until a trusted verification mechanism exists.
