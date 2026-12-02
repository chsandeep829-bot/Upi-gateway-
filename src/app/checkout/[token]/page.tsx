import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { getTurso } from "@/lib/turso";
import CheckoutStatus from "./CheckoutStatus";
import SandboxQr from "./SandboxQr";
import SandboxUpiButton from "./SandboxUpiButton";

export const runtime = "nodejs";

export default async function CheckoutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getTurso().execute({
    sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.customer_name, p.description, p.status,
                 p.expires_at, m.payment_merchant_name, m.public_merchant_id, m.upi_id
          FROM payment_links p JOIN merchants m ON m.uid = p.merchant_uid
          WHERE p.token_hash = ? LIMIT 1`,
    args: [tokenHash]
  });
  const link = result.rows[0];
  if (!link) notFound();
  const expired = Date.parse(String(link.expires_at)) <= Date.now();
  if (String(link.status) !== "active" || expired) {
    if (expired && String(link.status) === "active") {
      await getTurso().execute({
        sql: "UPDATE payment_links SET status = 'expired', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'active'",
        args: [String(link.id)]
      });
    }
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>This link has expired or has been cancelled. Contact the merchant for a new link.</p></section></main>;
  }

  const amountMinor = Number(link.amount_minor);
  const merchantName = String(link.payment_merchant_name || "").trim();
  const upiId = String(link.upi_id || "").trim();
  const orderRef = String(link.order_ref || "").trim();
  const validUpiId = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 100 || amountMinor > 100000000 ||
      !validUpiId || merchantName.length < 2 || merchantName.length > 100 ||
      !/^UPI-[A-F0-9]{10}$/.test(orderRef)) {
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>The merchant payment details are incomplete or invalid. Contact the merchant for assistance.</p></section></main>;
  }
  const amount = (amountMinor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amountFixed = (amountMinor / 100).toFixed(2);
  const upiUri = "upi://pay?" + new URLSearchParams({
    pa: upiId,
    pn: merchantName,
    am: amountFixed,
    cu: "INR",
    tn: orderRef,
    tr: orderRef
  }).toString();
  const expires = new Date(String(link.expires_at)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

  return (
    <main className="shell">
      <section className="payment-page checkout-page">
        <div className="payment-page-brand"><span className="payment-page-brand-mark">U</span><span>UPI Gateway</span></div>
        <div className="eyebrow">MERCHANT UPI PAYMENT REQUEST</div>
        <h1>{merchantName}</h1>
        <div className="checkout-amount"><span>Amount requested</span><strong>₹{amount}</strong></div>
        {String(link.description || "") && <div className="payment-detail"><span>Description</span><strong>{String(link.description)}</strong></div>}
        {String(link.customer_name || "") && <div className="payment-detail"><span>Customer</span><strong>{String(link.customer_name)}</strong></div>}
        <div className="payment-detail"><span>Merchant ID</span><strong>{String(link.public_merchant_id)}</strong></div>
        <div className="payment-detail"><span>Paying to UPI ID</span><strong>{upiId}</strong></div>
        <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong><p className="payment-reference-note">Check the payee name and amount in your UPI app before approving.</p></div>
        <div className="payment-detail"><span>Link expires</span><strong>{expires} IST</strong></div>
        <SandboxUpiButton upiUri={upiUri} />
        <SandboxQr upiUri={upiUri} />
        <CheckoutStatus token={token} />
        <div className="payment-disclaimer"><strong>Payment status is not automatic.</strong> This checkout opens a UPI payment request directly to the merchant's own UPI ID. The gateway does not hold or settle funds. Returning from a UPI app, a screenshot, customer claim or notification is not proof of payment. The merchant must independently confirm the credit in their bank account or authorized provider before recording an order as paid.</div>
      </section>
    </main>
  );
}
