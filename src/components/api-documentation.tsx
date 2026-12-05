"use client";

export default function ApiDocumentation() {
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://your-gateway-domain";
  return <div className="api-docs-content">
    <section className="api-doc-card">
      <div className="eyebrow">INTEGRATION GUIDE</div><h3>Payment API · Test mode</h3>
      <p>Use a test API key created in the API keys tab. Keep it on your server. Never expose it in browser JavaScript, mobile app source, GitHub commits or public logs.</p>
      <div className="api-doc-meta"><span>Base URL</span><code>{baseUrl}</code></div>
      <div className="api-doc-meta"><span>Authentication</span><code>Authorization: Bearer UPI_GATEWAY_TEST_…</code></div>
      <div className="api-doc-meta"><span>Content type</span><code>application/json</code></div>
    </section>
    <section className="api-doc-card"><h3>1. Create a test order</h3><p><b className="http-method">POST</b> <code>/api/v1/orders</code></p>
      <p>Required headers: <code>Authorization</code>, <code>Content-Type: application/json</code>, and a unique <code>Idempotency-Key</code> (8–100 safe characters).</p>
      <pre>{'curl -X POST "$GATEWAY_URL/api/v1/orders" \\\n  -H "Authorization: Bearer $UPI_GATEWAY_TEST_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: order-2026-0001" \\\n  -d \'{"amountMinor":49900,"currency":"INR","description":"Sample order"}\''}</pre>
      <p>Amount is in paise: <code>49900</code> means ₹499.00. Allowed range is ₹1–₹10,00,000. Currency is INR only. The response has <code>mode: "test"</code> and <code>paymentInitiated: false</code>.</p>
    </section>
    <section className="api-doc-card"><h3>2. Retrieve a test order</h3><p><b className="http-method">GET</b> <code>/api/v1/orders?id=ORDER_ID</code></p><p>Send the same Bearer test key. The API returns only orders belonging to that key’s merchant. A <code>test_created</code> status is a test record, not evidence that money was received.</p></section>
    <section className="api-doc-card"><h3>3. API key settings</h3><p>Create and revoke keys in the API keys tab. A new key is shown once. Copy it directly into your server-side secret manager. The dashboard stores a verification hash, not the plaintext API key.</p><p>Use separate keys for separate integrations, rotate exposed keys immediately, and never share credentials with customers or frontend code.</p></section>
    <section className="api-doc-card"><h3>4. Merchant provider connections</h3><p>Open <b>Connect Merchant</b> to save merchant API credentials issued by your selected provider. Credentials are encrypted at rest. A saved connection is pending until a provider-specific adapter, official authorization and sandbox verification are completed.</p><p>Google Pay, PhonePe UPI, Paytm UPI and BHIM are customer-facing UPI apps. They can use a merchant's UPI QR/intent, but they are not interchangeable payment gateway APIs.</p></section>
    <section className="api-doc-card"><h3>5. Payment verification and go-live</h3><p>This release does not initiate UPI payments or verify bank settlement. A successful API response means only that a test order record was created.</p><p>Do not mark orders paid from a redirect, screenshot, customer statement or manual client-side signal. Real-money processing requires an authorized payment-provider or bank integration, its official API contract, authoritative reconciliation and required business onboarding and security/compliance review.</p></section>
  </div>;
}