"use client";

import { useState } from "react";

const fullDocumentation = [
  "UPI Gateway — API & Webhook Documentation",
  "",
  "ANDROID NOTIFICATION WEBHOOK",
  "POST /api/macrodroid/notification",
  "Authentication: Authorization: Bearer <DEVICE_TOKEN>",
  "Create the device token in Dashboard > Connect Merchant and paste it into the Android Notification Forwarder app. Keep it secret.",
  "Content-Type: application/json",
  "Allowed source: google_pay, bank_sms, test",
  "Example: { source: \"google_pay\", title: \"Payment received\", message: \"Received ₹125.00 ... MBG-A1B2C3D4E5\", sender: \"UPI\", app: \"Google Pay\", received_at: \"2026-12-06T10:00:00Z\" }",
  "The receiver accepts message/notification/text, title, sender/address, app/app_name and received_at.",
  "Success response includes ok, accepted, stored, paymentVerified:false, autoAccepted:false, matchedOrderRef and status. A match moves the order to pending_verification only.",
  "401 means missing, invalid, unknown or revoked device token. 400 means invalid JSON or unsupported source. 500 means server could not accept the event.",
  "",
  "GENERIC SIGNED PAYMENT WEBHOOK INTAKE",
  "POST /api/webhooks/payments",
  "Headers: Content-Type: application/json; X-Payment-Signature: sha256=<64-character-hex-HMAC>",
  "HMAC-SHA256 is calculated over the exact raw UTF-8 request body using PAYMENT_WEBHOOK_SECRET.",
  "Required Worker secrets: PAYMENT_WEBHOOK_SECRET and PAYMENT_PROVIDER_CODE.",
  "Payload: { eventId, eventType, orderRef, amountMinor, currency: \"INR\", transactionId, providerCode, merchantAccountId }.",
  "Allowed eventType: payment.succeeded, payment.failed, payment.pending. amountMinor is paise.",
  "A payment.succeeded event is recorded as needs_review and returns HTTP 202 with paid:false. This generic intake does not independently verify settlement or mark an order paid.",
  "HTTP errors: 400 invalid fields, 401 invalid signature, 403 provider/account mismatch, 404 order not found, 409 amount/currency mismatch, 503 missing webhook configuration.",
  "",
  "OUTGOING MERCHANT WEBHOOKS",
  "Outbound merchant webhook delivery, endpoint configuration, signing secrets, retries and delivery logs are not implemented in the current release.",
  "",
  "LIVE CHECKOUT API",
  "POST /api/v1/live/orders; GET /api/v1/live/orders?id=ORDER_ID. Use a Live API key, JSON body with amountMinor in paise and an Idempotency-Key.",
  "The live API creates a hosted UPI intent checkout. It does not itself confirm bank settlement.",
  "",
  "TEST API",
  "POST /api/v1/orders; GET /api/v1/orders?id=ORDER_ID. Test keys only; creates database test orders, not live payments."
].join("\\n");

export default function ApiDocumentation() {
  const [copied, setCopied] = useState(false);
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://upi-gateway.fancy-sunset-3893.workers.dev";

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(fullDocumentation);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return <div className="api-docs-content">
    <div className="api-doc-toolbar">
      <div><div className="eyebrow">DEVELOPER DOCUMENTATION</div><h2>API &amp; Webhook Guide</h2><p>Live checkout, Android notification webhook, signed payment webhook intake and deployment configuration.</p></div>
      <button type="button" className="api-doc-copy-button" onClick={copyAll}>{copied ? "Copied documentation" : "Copy documentation"}</button>
    </div>
    <section className="api-doc-card">
      <div className="eyebrow">BASE URL</div><h3>Gateway endpoint</h3>
      <div className="api-doc-meta"><span>Base URL</span><code>{baseUrl}</code></div>
      <p>Use the HTTPS base URL with the endpoint paths below. Keep all API keys, device tokens and webhook secrets private.</p>
    </section>
    <section className="api-doc-card">
      <h3>1. Android Notification Forwarder webhook</h3>
      <p><b className="http-method">POST</b> <code>/api/macrodroid/notification</code></p>
      <p><b>Authentication:</b> <code>Authorization: Bearer DEVICE_TOKEN</code></p>
      <p>Generate the device token from <b>Dashboard → Connect Merchant</b>, then enter it in your Android Notification Forwarder app. The server stores only a SHA-256 hash. Never publish or share the token.</p>
      <p><b>Content-Type:</b> <code>application/json</code>. Allowed <code>source</code> values: <code>google_pay</code>, <code>bank_sms</code>, <code>test</code>.</p>
      <pre>{'{\n  "source": "google_pay",\n  "title": "Payment received",\n  "message": "Received ₹125.00 ... MBG-A1B2C3D4E5",\n  "sender": "UPI",\n  "app": "Google Pay",\n  "received_at": "2026-12-06T10:00:00Z"\n}'}</pre>
      <p>Accepted text fields: <code>message</code> (or <code>notification</code>/<code>text</code>), <code>title</code>, <code>sender</code> (or <code>address</code>), <code>app</code> (or <code>app_name</code>) and <code>received_at</code>.</p>
      <p>A successful response includes <code>ok</code>, <code>accepted</code>, <code>stored</code>, <code>matchedOrderRef</code>, <code>paymentVerified: false</code> and <code>autoAccepted: false</code>. A matching reference and amount moves the order to <code>pending_verification</code>; this endpoint does not mark it paid.</p>
      <p><b>Responses:</b> <code>401</code> invalid/missing/revoked token; <code>400</code> invalid JSON or unsupported source; <code>500</code> server error.</p>
    </section>
    <section className="api-doc-card">
      <h3>2. Generic signed payment webhook intake</h3>
      <p><b className="http-method">POST</b> <code>/api/webhooks/payments</code></p>
      <p><b>Headers:</b> <code>Content-Type: application/json</code> and <code>X-Payment-Signature: sha256=&lt;64-character-hex-HMAC&gt;</code>.</p>
      <p>The sender must calculate HMAC-SHA256 over the <b>exact raw UTF-8 request body</b> using <code>PAYMENT_WEBHOOK_SECRET</code>. Do not parse and re-serialize JSON before signing.</p>
      <p><b>Required Cloudflare Worker secrets:</b> <code>PAYMENT_WEBHOOK_SECRET</code> and <code>PAYMENT_PROVIDER_CODE</code>. The provider code in the payload must match the configured value.</p>
      <pre>{'{\n  "eventId": "evt_20261206_000001",\n  "eventType": "payment.succeeded",\n  "orderRef": "MBG-A1B2C3D4E5",\n  "amountMinor": 12500,\n  "currency": "INR",\n  "transactionId": "provider-transaction-reference",\n  "providerCode": "your_configured_sender",\n  "merchantAccountId": "merchant-account-reference"\n}'}</pre>
      <p>Allowed event types: <code>payment.succeeded</code>, <code>payment.failed</code>, <code>payment.pending</code>. <code>amountMinor</code> is paise (12500 = ₹125.00). Successful intake is deduplicated by provider event ID.</p>
      <p>A <code>payment.succeeded</code> event is stored as <code>needs_review</code> and returns HTTP <code>202</code> with <code>paid: false</code>. This generic intake is not a provider-specific settlement verifier and does not mark orders paid.</p>
      <p><b>Responses:</b> <code>400</code> invalid fields; <code>401</code> invalid signature; <code>403</code> provider/account mismatch; <code>404</code> order not found; <code>409</code> amount/currency mismatch; <code>503</code> missing webhook configuration.</p>
    </section>
    <section className="api-doc-card">
      <h3>3. Outgoing merchant webhooks</h3>
      <p><badge>Not available in this release</badge></p>
      <p>The gateway does not currently send outbound payment events to merchant callback URLs. Merchant endpoint setup, per-merchant signing secrets, retries and delivery logs are not implemented yet.</p>
    </section>
    <section className="api-doc-card">
      <h3>4. Live UPI checkout API</h3>
      <p><b className="http-method">POST</b> <code>/api/v1/live/orders</code> · <b className="http-method">GET</b> <code>/api/v1/live/orders?id=ORDER_ID</code></p>
      <p>Use a Live API key, <code>Content-Type: application/json</code>, and an <code>Idempotency-Key</code>. Send <code>amountMinor</code> as integer paise and <code>currency: "INR"</code>. This creates a hosted UPI intent checkout; it is not independent bank settlement verification.</p>
    </section>
    <section className="api-doc-card">
      <h3>5. Test API</h3>
      <p><b className="http-method">POST</b> <code>/api/v1/orders</code> · <b className="http-method">GET</b> <code>/api/v1/orders?id=ORDER_ID</code></p>
      <p>Test keys only. Creates database test orders and does not initiate a live payment.</p>
    </section>
    <section className="api-doc-card">
      <h3>6. Webhook configuration</h3>
      <p>For the generic signed payment intake, add <code>PAYMENT_WEBHOOK_SECRET</code> and <code>PAYMENT_PROVIDER_CODE</code> as encrypted Cloudflare Worker secrets and keep the GitHub Actions deployment secrets in sync. These values do not configure the Android device token; that token is generated separately under Connect Merchant.</p>
      <p>Do not put secrets in frontend code, public documentation, URLs or Git commits. Rotate any exposed secret.</p>
      <p><a href="https://github.com/chsandeep829-bot/Upi-gateway-/blob/main/docs/INTEGRATION.md" target="_blank" rel="noreferrer">Open the full integration guide in GitHub</a></p>
    </section>
  </div>;
}
