# Payment lifecycle integration plan

## Purpose

Adapt selected, independently implemented engineering patterns from the public YouPI-PG project to this existing UPI Gateway. This document is an original integration plan; it does not copy or import YouPI-PG source code.

## Preserve the current product

- Keep the existing Next.js 15 / React / TypeScript application.
- Keep Firebase Authentication and server-side Firebase token verification.
- Keep Turso/libSQL as the application database and the current Cloudflare Workers/OpenNext deployment.
- Keep the existing merchant dashboard, visual identity, public merchant payment page, and API.
- Keep the two Android applications separate: the merchant/payment dashboard app and the notification-listener app.
- Do not replace the current stack with YouPI-PG's Node microservice/SQLite layout.

## Payment lifecycle

Use integer paise for every amount and create payment sessions only on the server. A browser return URL, QR scan, UPI app launch, customer-submitted UTR, screenshot, SMS, or notification is not proof that funds reached the intended account.

Suggested states:

1. `created` — server has created an idempotent order/session.
2. `awaiting_payment` — customer has been shown the merchant's payment instructions.
3. `customer_claimed` — customer says payment was made; this is only a claim.
4. `under_review` — evidence is awaiting an authorized adult merchant/operator's review.
5. `reconciled` — the receiving account's bank record has been checked and the payment has been matched to the order.
6. `expired`, `cancelled`, or `rejected` — terminal non-paid outcomes.
7. `refunded` — only after a refund is independently recorded.

Only the reconciliation workflow may transition an order to `reconciled`. Notification observations are stored as non-authoritative evidence and must never change an order to paid automatically. Enforce exact merchant, amount, currency, reference, account, date, and duplicate checks, plus persistent idempotency.

## API credentials and webhooks

- Generate merchant API keys and webhook HMAC secrets independently with cryptographically secure randomness.
- Store only API-key hashes; encrypt webhook secrets at rest and reveal each secret only once.
- Never expose either secret in browser code or Android client configuration.
- Keep newly registered endpoints disabled until webhook delivery is implemented. Apply migration `0005_disable_webhooks_until_delivery.sql` to disable any previously enabled endpoint records.
- When delivery is implemented, use a persistent outbox with retries, stable delivery IDs, event timestamps, raw-body HMAC-SHA256 verification guidance, and receiver-side deduplication.
- Before any future outbound delivery, resolve the destination hostname and reject private/reserved IP ranges at connection time; hostname checks at registration alone do not prevent DNS rebinding or private-address resolution.
- Keep the existing test API explicitly test-only until an approved payment provider/bank integration exists.
- Do not claim webhooks are operational until delivery, retries, signature verification tests, and failure monitoring pass.

## Notification listener privacy

- Keep the notification listener as a separate Android app with explicit user-granted notification access.
- Allow the user to choose which apps are observed and provide a clear pause/revoke control.
- Minimize stored content; never collect OTPs, passwords, or unrelated private messages.
- Treat notification text only as a possible review clue, not settlement evidence.
- Prefer on-device processing and avoid uploading full notification previews unless the user explicitly enables a narrowly scoped feature.

## Database and operational controls

- Add migrations rather than changing live tables manually.
- Use database transactions for state transitions and unique constraints for idempotency and delivery deduplication.
- Add audit records for credential creation/rotation/revocation and all review decisions.
- Configure backups and test restores; protect encryption keys and service credentials in the hosting secret manager.
- Add request-size limits, distributed/edge rate limiting, monitoring, retention controls, and an incident/secret-rotation runbook.

## Delivery phases

### Phase 1 — Audit and test-mode hardening
- Map current tables, routes, public payment page, and both Android app branches.
- Add automated tests for idempotency, amount mismatch, ownership isolation, invalid state transitions, duplicate events, and webhook signatures.
- Fix API-key and webhook-secret creation/rotation and make the test-only status visible in the dashboard and API docs.

### Phase 2 — Original checkout and review workflow
- Implement server-created payment sessions and a branded checkout page using the merchant's saved UPI details.
- Add a QR/UPI-intent presentation only as payment instructions; show a persistent pending state until independently reconciled.
- Add a review queue and auditable decision flow. Keep live-money review disabled until an eligible adult business representative has obtained appropriate bank/provider approval.

### Phase 3 — Durable webhook and merchant integration
- Implement the transactional outbox, signed deliveries, retries, delivery history, and receiver verification examples.
- Add SDK documentation and sandbox examples that cannot accidentally represent test orders as paid.

### Phase 4 — Android privacy and release validation
- Validate app selection, notification permission UX, pause/revoke behavior, minimal data retention, and privacy disclosures.
- Run CI, migration checks, Android builds, API tests, and a security review before any release.

## Non-negotiable release gates

This software plan does not establish bank/NPCI approval, payment-aggregator authorization, or permission to process payments for other merchants. Real-money use requires an eligible adult business representative to handle provider/bank onboarding and contractual obligations, plus qualified legal/compliance and independent security review. Until then, development and testing remain sandbox/test-mode only.

## Reference

The public YouPI-PG repository is used only as an architectural reference. Its own security remediation and deployment checklist identify unresolved settlement-truth, persistence, credential-separation, and production-readiness concerns. Review those documents directly before relying on any of its design claims.
