# RBL UPI Collections integration status

## Scope

This document records the RBL UPI Collections API contract reviewed from the supplied OpenAPI document and the implementation gates for this repository.

The API is a server-to-server collection flow. It is not a QR-generation API. The documented collection operation raises a UPI collect request to the payer VPA; a successful API response means the request was accepted, not that the payer completed payment.

## Documented operations

1. Channel Partner Login — obtains a session token; the document states a 60-minute validity.
2. Get Authorization Token — obtains the token/HMAC material used by subsequent operations.
3. Get Transaction ID — obtains a transaction identifier to pass to the collection operation.
4. Validate VPA — optional payer-VPA validation.
5. Collect Money — submits payer VPA, payee VPA, amount and transaction context.
6. Transaction Requery — checks status using a UPI transaction ID or partner reference; documented states include Success, Failure and In Progress.

## Integration gates — do not guess these

The supplied document has unresolved or inconsistent details:

- Public collection path appears as `/upi/collectons` in the path/assembly while the description spells it `/upi/collections`. RBL must confirm the exact public path.
- Request type is described as JSON while example request/response bodies are XML. RBL must provide the actual content types and canonical request/response examples.
- HMAC/token generation is described but the exact algorithm, canonical field order, encoding and key derivation are not specified.
- Basic Authorization and portal Client ID/Client Secret are mentioned, but the exact header/parameter placement must be confirmed.
- The OpenAPI schemas contain inconsistent required-property names for Validate VPA and Collect Money. RBL must confirm the accepted request schema.
- Multi-merchant/sub-merchant onboarding, merchant-specific payee VPA mapping and settlement behaviour are not established by this document.
- Automatic bank-to-server payment callbacks are not established by this document. Requery is a pull/status operation.

## Repository integration rules

- Keep RBL credentials and tokens server-side only. Never expose them through `NEXT_PUBLIC_*`, browser responses or Git.
- Do not mark an order paid when Collect Money returns accepted/success. Confirm final payment state through the bank's authenticated final-status mechanism.
- Match merchant mapping, order reference, exact INR amount and provider transaction reference before any paid transition.
- Treat In Progress as pending and use bounded requery/backoff. Make requery processing idempotent.
- Do not use Android notification forwarding or phone notification parsing as payment proof.
- Do not enable live RBL processing until RBL confirms the unresolved protocol and commercial/merchant onboarding requirements.

## Planned application flow

1. Authenticate the gateway merchant API request.
2. Resolve the bank-approved RBL merchant/aggregator mapping for that merchant.
3. Create and persist a unique gateway order/reference.
4. Obtain/refresh the RBL channel-partner session and authorization material.
5. Obtain an RBL transaction ID.
6. Optionally validate the payer VPA if the business flow requires it.
7. Submit the collect request.
8. Store the bank response as request-accepted/pending — never as paid.
9. Requery using the documented reference mode until a final bank status is available.
10. Verify bank response and order/merchant/amount mapping, then update payment state and dispatch the gateway merchant webhook.

## Required RBL confirmations before live adapter coding

- Correct public base URL and exact endpoint paths for all six operations.
- Complete Basic Auth and Client ID/Secret header requirements.
- HMAC algorithm, canonicalization, key derivation and sample test vectors.
- Exact JSON or XML wire format, including corrected schemas and sample responses.
- Whether one aggregator can serve multiple independent merchants, how each merchant is onboarded, and how each payee VPA and settlement account is mapped.
- Final status semantics, requery limits/rate limits and whether an authenticated server-to-server callback exists.
- UAT credentials, test merchant/aggregator IDs, certificates/IP allowlisting, production activation and support contacts.

Until these are confirmed, this repository must continue to report its existing UPI-intent flow as not independently bank-verified.