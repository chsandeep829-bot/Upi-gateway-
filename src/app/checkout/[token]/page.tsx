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

  const amount = (Number(link.amount_minor) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const expires = new Date(String(link.expires_at)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  return (
    <main className="shell">
      <section className="payment-page checkout-page">
        <div className="payment-page-brand"><span className="payment-page-brand-mark">U</span><span>UPI Gateway</span></div>
        <div className="eyebrow">MERCHANT PAYMENT LINK · TEST MODE</div>
        <h1>{String(link.payment_merchant_name)}</h1>
        <div className="checkout-amount"><span>Amount requested</span><strong>₹{amount}</strong></div>
        {String(link.description || "") && <div className="payment-detail"><span>Description</span><strong>{String(link.description)}</strong></div>}
        {String(link.customer_name || "") && <div className="payment-detail"><span>Customer</span><strong>{String(link.customer_name)}</strong></div>}
        <div className="payment-detail"><span>Merchant ID</span><strong>{String(link.public_merchant_id)}</strong></div>
        <div className="payment-detail"><span>UPI ID</span><strong>{String(link.upi_id)}</strong></div>
        <div className="payment-detail"><span>Order reference</span><strong>{String(link.order_ref)}</strong><p className="payment-reference-note">If your UPI app offers a payment note/reference field, you may enter this reference there.</p></div>
        <div className="payment-detail"><span>Link expires</span><strong>{expires} IST</strong></div>
        <SandboxUpiButton amount={amount} orderRef={String(link.order_ref)} merchantId={String(link.public_merchant_id)} merchantName={String(link.payment_merchant_name)} upiId={String(link.upi_id)} />
        <SandboxQr orderRef={String(link.order_ref)} amountMinor={Number(link.amount_minor)} />
        <CheckoutStatus token={token} />
        <div className="payment-disclaimer"><strong>Instructions only:</strong> This link displays merchant-provided UPI details and an amount. It does not start a UPI transaction, collect money, or confirm payment. A matching notification is provisional only; verify the credit directly with the bank or an authorized payment provider before marking the order as paid.</div>
      </section>
    </main>
  );
}
