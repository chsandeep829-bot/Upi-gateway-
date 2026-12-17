# UPI checkout, webhook verification and reconciliation

## Checkout behaviour
- The authenticated merchant creates a payment link. The amount is persisted in Turso as integer paise; checkout reads that server-stored amount and builds the UPI parameters.
- Checkout shows the unique order reference in the UPI `tr` field, formatted INR amount, app launch options and an optional QR code.
- Web browsers cannot reliably enumerate installed Android apps. The system UPI link delegates app selection to Android; app-specific intent URLs are best-effort only. A native Android wrapper needs Android package visibility declarations and native intent resolution.
- Android native wrapper manifest package visibility example:
```xml
<queries>
  <intent>
    <action android:name="android.intent.action.VIEW" />
    <data android:scheme="upi" android:host="pay" />
  </intent>
</queries>
```
  The native layer can query activities for an `ACTION_VIEW` intent with `upi://pay`, present installed handlers, and launch the selected handler. This Next.js web repository does not contain a native Android application/manifest.
- The QR encodes the same UPI URI. It is a payment initiation aid, not proof of payment.

## Order creation and status
- Payment-link creation inserts a matching `payment_orders` row in the same Turso transaction. Order ID and reference are generated server-side. Migration 0019 backfills order records for existing payment links.
- Public checkout status is read-only and keyed by the high-entropy checkout token. Client callbacks never change payment state.
- Merchant reconciliation is available at `GET /api/merchant/reconciliation` with Firebase bearer authentication. Optional filters: `status=pending|paid|failed`, `limit=1..100`.
- Checkout polls `GET /api/checkout/{token}/status`. In the current implementation, an authenticated Android/SMS notification with one exact active order-reference and amount match can change the order to `paid`; this is notification-based acceptance, not independent bank settlement proof. The generic signed webhook intake records successful events as `needs_review` and does not itself mark an order paid.

## Signed webhook adapter contract
Endpoint: `POST /api/webhooks/payments`

Header: `X-Payment-Signature: sha256=<lowercase hex HMAC-SHA256>`

The signature is HMAC-SHA256 over the exact raw request body using `PAYMENT_WEBHOOK_SECRET`. Example JSON:
```json
{
  "eventId": "provider-event-unique-id",
  "eventType": "payment.succeeded",
  "orderRef": "UPI-ABC1234567",
  "amountMinor": 12500,
  "currency": "INR",
  "transactionId": "provider-transaction-id"
}
```
Supported events: `payment.succeeded`, `payment.failed`, `payment.pending`. Success requires a provider transaction ID. The handler validates signature, event ID, order reference, exact paise amount and INR currency; duplicate events are idempotent. Paid orders cannot be downgraded by later failure/pending events.

**Production limitation:** This is a generic signed-webhook adapter contract, not a live integration with a named PSP. Before production, implement the selected provider's official signature verification/canonicalization, event schema and server-side order/status API as required. Do not assume a provider can emit this exact payload. Raw UPI intents and QR codes do not provide trusted settlement confirmation. UPI apps may apply NPCI/PSP risk checks to unverified merchant VPA/intent requests.

## Environment placeholders
- `MERCHANT_UPI_VPA`, `MERCHANT_NAME`: optional defaults; authenticated merchant profile remains authoritative for a payment link.
- `PAYMENT_PROVIDER_CODE`: provider adapter identifier.
- `PAYMENT_GATEWAY_BASE_URL`, `PAYMENT_STATUS_ENDPOINT`: placeholders for provider-specific server adapter.
- `PAYMENT_WEBHOOK_SECRET`: server-only webhook secret. Store it in deployment secrets, never in Git or client code.
