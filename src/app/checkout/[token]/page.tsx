import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { getTurso } from "@/lib/turso";
import MivoPayCheckout from "./MivoPayCheckout";

export const runtime = "nodejs";

export default async function CheckoutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getTurso().execute({
    sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.customer_name, p.description, p.status,
                 p.expires_at, m.payment_merchant_name, m.public_merchant_id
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
  const orderRef = String(link.order_ref || "").trim();
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 100 || amountMinor > 100000000 ||
      merchantName.length < 2 || merchantName.length > 100) {
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>The merchant payment details are incomplete or invalid. Contact the merchant for assistance.</p></section></main>;
  }
  const amount = (amountMinor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const expires = new Date(String(link.expires_at)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

  return (
    <main className="shell">
      <section className="payment-page checkout-page">
        <div className="payment-page-brand"><span className="payment-page-brand-mark">U</span><span>UPI Gateway</span></div>
        <div className="eyebrow">SECURE MERCHANT PAYMENT</div>
        <h1>{merchantName}</h1>
        <div className="checkout-amount"><span>Requested amount</span><strong>₹{amount}</strong></div>
        {String(link.description || "") && <div className="payment-detail"><span>Description</span><strong>{String(link.description)}</strong></div>}
        {String(link.customer_name || "") && <div className="payment-detail"><span>Customer</span><strong>{String(link.customer_name)}</strong></div>}
        <div className="payment-detail"><span>Merchant ID</span><strong>{String(link.public_merchant_id || "—")}</strong></div>
        <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong></div>
        <div className="payment-detail"><span>Link expires</span><strong>{expires} IST</strong></div>
        <MivoPayCheckout token={token} />
        <div className="payment-disclaimer"><strong>Secure payment verification.</strong> Payment is marked successful only after MivoPay sends a valid signed payment-success webhook or its authenticated order-status API confirms payment. Returning from the cashier page, a screenshot or a customer claim is never treated as proof of payment.</div>
      </section>
    </main>
  );
}
