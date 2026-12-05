import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { getTurso } from "@/lib/turso";
import SandboxUpiButton from "./SandboxUpiButton";

export const runtime = "nodejs";

export default async function CheckoutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getTurso().execute({
    sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.customer_name, p.description, p.status, p.payment_status,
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
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 100 || amountMinor > 100000000 ||
      merchantName.length < 2 || merchantName.length > 100 || !/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) {
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>The merchant payment details are incomplete or invalid. Contact the merchant for assistance.</p></section></main>;
  }
  const amount = (amountMinor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const expires = new Date(String(link.expires_at)).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
  const upiUri = "upi://pay?" + new URLSearchParams({ pa: upiId, pn: merchantName, am: (amountMinor / 100).toFixed(2), cu: "INR", tn: String(link.description || orderRef).slice(0, 80), tr: orderRef }).toString();

  return (
    <main className="shell checkout-shell">
      <style>{`
        .checkout-shell{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px 16px;background:radial-gradient(ellipse at top,#25324b 0%,#111827 55%,#090f1c 100%)}
        .checkout-card{width:100%;max-width:440px;background:#fff;color:#111827;border-radius:20px;overflow:hidden;box-shadow:0 28px 90px rgba(0,0,0,.38);animation:checkoutRise .4s ease-out}
        @keyframes checkoutRise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
        .checkout-head{background:#0b1221;color:white;padding:25px 25px 30px;position:relative}
        .checkout-brand{display:flex;align-items:center;gap:9px;color:#cbd5e1;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
        .checkout-brand-mark{display:grid;place-items:center;width:29px;height:29px;border-radius:9px;background:#2563eb;color:white;font-weight:800;font-size:16px}
        .checkout-merchant{font-size:21px;font-weight:700;margin:20px 0 13px;letter-spacing:-.02em}
        .checkout-amount-big{display:flex;align-items:baseline;gap:5px;font-size:34px;font-weight:800;letter-spacing:-.04em}
        .checkout-amount-big span{font-size:21px;color:#cbd5e1}
        .checkout-head-note{font-size:11px;color:#9ca3af;margin-top:5px}
        .checkout-body{padding:22px 24px 20px}
        .checkout-step{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:750;margin-bottom:14px}
        .checkout-step-number{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:#eaf1ff;color:#2563eb;font-size:11px}
        .checkout-meta{display:grid;gap:9px;margin:0 0 18px}
        .checkout-meta-row{display:flex;justify-content:space-between;gap:14px;font-size:11px;color:#6b7280}
        .checkout-meta-row strong{color:#374151;text-align:right;font-weight:650;overflow-wrap:anywhere}
        .checkout-divider{height:1px;background:#e5e7eb;margin:18px 0}
        .checkout-apps{display:flex;justify-content:center;gap:9px;flex-wrap:wrap;margin-top:12px}
        .checkout-app-chip{border:1px solid #e5e7eb;border-radius:7px;padding:6px 10px;font-size:11px;font-weight:750;color:#374151;background:#fff}
        .checkout-foot{padding:12px 16px;background:#f9fafb;border-top:1px solid #f3f4f6;text-align:center;color:#6b7280;font-size:9px;letter-spacing:.1em;text-transform:uppercase}
        @media(max-width:420px){.checkout-shell{padding:12px}.checkout-card{border-radius:16px}.checkout-body{padding:19px}}
      `}</style>
      <section className="checkout-card">
        <header className="checkout-head">
          <div className="checkout-brand"><span className="checkout-brand-mark">U</span><span>UPI Gateway · UPI Checkout</span></div>
          <h1 className="checkout-merchant">{merchantName}</h1>
          <div className="checkout-amount-big"><span>₹</span>{amount}</div>
          <p className="checkout-head-note">Amount requested by the merchant · INR</p>
        </header>
        <div className="checkout-body">
          <div className="checkout-step"><span className="checkout-step-number">1</span><span>Review payment details</span></div>
          <div className="checkout-meta">
            {String(link.description || "") && <div className="checkout-meta-row"><span>Description</span><strong>{String(link.description)}</strong></div>}
            {String(link.customer_name || "") && <div className="checkout-meta-row"><span>Customer</span><strong>{String(link.customer_name)}</strong></div>}
            <div className="checkout-meta-row"><span>Merchant ID</span><strong>{String(link.public_merchant_id || "—")}</strong></div>
            <div className="checkout-meta-row"><span>Order reference</span><strong>{orderRef}</strong></div>
            <div className="checkout-meta-row"><span>Link expires</span><strong>{expires} IST</strong></div>
          </div>
          <div className="checkout-divider" />
          <div className="checkout-step"><span className="checkout-step-number">2</span><span>Pay using your UPI app</span></div>
          <SandboxUpiButton upiUri={upiUri} upiId={upiId} amount={amount} orderRef={orderRef} token={token} />
          <div className="checkout-meta-row"><span>Pay to UPI ID</span><strong>{upiId}</strong></div>
          <div className="checkout-apps" aria-label="Supported UPI apps">
            <span className="checkout-app-chip">Google Pay</span>
            <span className="checkout-app-chip">PhonePe</span>
            <span className="checkout-app-chip">Paytm</span>
            <span className="checkout-app-chip">BHIM</span>
          </div>
          <div className="checkout-divider" />
          <div className="checkout-step"><span className="checkout-step-number">3</span><span>Wait for verified payment confirmation</span></div>
          <p style={{fontSize:11,lineHeight:1.6,color:"#6b7280",margin:0}}>After approving the payment in your UPI app, return to this page. Opening an app or copying payment details does not confirm that money was received. The order stays pending until an authorized provider integration verifies the payment.</p>
          <p style={{fontSize:10,lineHeight:1.55,color:"#9ca3af",margin:"14px 0 0"}}>Never share your UPI PIN or OTP. Enter your PIN only inside your trusted UPI app.</p>
        </div>
        <footer className="checkout-foot"> <span aria-hidden="true">🔒</span> &nbsp; Direct UPI payment · Merchant details</footer>
      </section>
    </main>
  );
}
