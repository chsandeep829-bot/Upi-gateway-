"use client";

import { useState } from "react";

const fullDocumentation = "UPI Gateway API & Webhook Guide. See the complete guide displayed on this page.";

export default function ApiDocumentation() {
  const [copied, setCopied] = useState(false);
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://your-gateway-domain";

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
      <div><div className="eyebrow">DEVELOPER DOCUMENTATION</div><h2>API &amp; Webhook Guide</h2><p>Live UPI checkout, test API, notification reconciliation, webhook intake and deployment secrets.</p></div>
      <button type="button" className="api-doc-copy-button" onClick={copyAll}>{copied ? "Copied all documentation" : "Copy all documentation"}</button>
    </div>
    <section className="api-doc-card">
      <div className="eyebrow">LIVE CHECKOUT</div><h3>Merchant UPI payment links</h3>
      <p>The dashboard creates real UPI checkout links with a fixed amount, merchant VPA and unique MBG order reference. Customers complete payment in their UPI app. This is a live UPI handoff, not a bank collection API or independent settlement verification.</p>
      <div className="api-doc-meta"><span>Base URL</span><code>{baseUrl}</code></div>
      <div className="api-doc-meta"><span>Checkout</span><code>/checkout/&lt;token&gt;</code></div>
      <div className="api-doc-meta"><span>Order reference</span><code>MBG-…</code></div>
    </section>
    <section className="api-doc-card"><h3>1. Live UPI intent API</h3><p><b className="http-method">POST</b> <code>/api/v1/live/orders</code> · <b className="http-method">GET</b> <code>/api/v1/live/orders?id=ORDER_ID</code></p><p>Use a Live API key from the API keys tab. This creates a hosted UPI checkout using your saved merchant UPI ID. Send integer paise and an Idempotency-Key. Notification matching is not bank verification.</p></section><section className="api-doc-card"><h3>2. Test API — development only</h3><p><b className="http-method">POST</b> <code>/api/v1/orders</code></p><p>The current public API still uses test keys and creates database-only test orders. It returns <code>mode: "test"</code> and <code>paymentInitiated: false</code>. It is not a live payment API.</p><pre>{'curl -X POST "$GATEWAY_URL/api/v1/orders" \\\n  -H "Authorization: Bearer $UPI_GATEWAY_TEST_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: merchant-order-0001" \\\n  -d \'{"amountMinor":12500,"currency":"INR","description":"Development test"}\''}</pre><p><code>amountMinor</code> is paise: <code>12500</code> = ₹125.00. Retrieve with <b className="http-method">GET</b> <code>/api/v1/orders?id=ORDER_ID</code>.</p></section>
    <section className="api-doc-card"><h3>3. Android notification matching</h3><p><b className="http-method">POST</b> <code>/api/macrodroid/notification</code></p><p>The Android Notification Forwarder sends authenticated notifications. A matching order reference + amount moves an order only to <code>pending_verification</code>. It never marks an order paid or bank-verified. Duplicates, delays and spoofing are possible; reconcile against an authorised bank/provider settlement record.</p></section>
    <section className="api-doc-card"><h3>4. Generic webhook review intake</h3><p><b className="http-method">POST</b> <code>/api/webhooks/payments</code></p><p>Requires <code>PAYMENT_WEBHOOK_SECRET</code> and <code>PAYMENT_PROVIDER_CODE</code>. Header: <code>X-Payment-Signature: sha256=&lt;hex&gt;</code>, HMAC-SHA256 over the exact raw UTF-8 body. It validates order, account, amount and currency, then records a success signal as <code>needs_review</code> with <code>paid: false</code>. It is not a provider-specific settlement verifier.</p><pre>{'{\n  "eventId": "evt_20261206_000001",\n  "eventType": "payment.succeeded",\n  "orderRef": "MBG-A1B2C3D4E5",\n  "amountMinor": 12500,\n  "currency": "INR",\n  "transactionId": "sender-transaction-reference",\n  "providerCode": "your_configured_sender",\n  "merchantAccountId": "merchant-account-reference"\n}'}</pre></section>
    <section className="api-doc-card"><h3>5. GitHub Actions secrets</h3><p>Add secrets under repository <b>Settings → Secrets and variables → Actions</b>. The deploy workflow applies runtime secrets to the Cloudflare Worker using Wrangler.</p><ul><li><code>CLOUDFLARE_API_TOKEN</code></li><li><code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code></li><li><code>FIREBASE_ADMIN_PROJECT_ID</code>, <code>FIREBASE_ADMIN_CLIENT_EMAIL</code>, <code>FIREBASE_ADMIN_PRIVATE_KEY</code></li><li><code>B2_ENDPOINT</code>, <code>B2_REGION</code>, <code>B2_BUCKET</code>, <code>B2_KEY_ID</code>, <code>B2_APPLICATION_KEY</code></li><li><code>APP_ENCRYPTION_KEY</code> (64 hex characters), <code>APP_BASE_URL</code></li><li>Optional webhook: <code>PAYMENT_WEBHOOK_SECRET</code>, <code>PAYMENT_PROVIDER_CODE</code></li></ul><p>Use encrypted Secrets, not ordinary Variables, for credentials. The webhook secrets only enable generic review intake; they do not create a live provider adapter.</p></section>
    <section className="api-doc-card"><h3>6. Verification limits</h3><p>Live keys and live UPI intent order creation are implemented. A notification match is not bank verification. Independent settlement verification still requires an authorised bank or payment-provider server-side interface. The generic webhook route remains a review-intake endpoint, not a provider-specific verifier.</p><p><a href="https://github.com/chsandeep829-bot/Upi-gateway-/blob/main/docs/INTEGRATION.md" target="_blank" rel="noreferrer">Open complete integration guide in GitHub</a></p></section>
  </div>;
}
