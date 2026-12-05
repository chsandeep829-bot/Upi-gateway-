import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { getTurso } from "@/lib/turso";
import SandboxUpiButton from "./SandboxUpiButton";

export const runtime = "nodejs";

const CHECKOUT_THEMES = ["cricket","purple-bloom","royal-gold","neon-shield","forest","heritage","cosmic","black-gold","aurora","festive"] as const;
type CheckoutTheme = typeof CHECKOUT_THEMES[number];

export default async function CheckoutPage({
  params,
  searchParams
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ theme?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const theme: CheckoutTheme = CHECKOUT_THEMES.includes(query.theme as CheckoutTheme)
    ? query.theme as CheckoutTheme
    : "cricket";

  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getTurso().execute({
    sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.customer_name, p.description,
                 p.status, p.payment_status, p.expires_at,
                 m.payment_merchant_name, m.public_merchant_id, m.upi_id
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
      merchantName.length < 2 || merchantName.length > 100 ||
      !/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) {
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>The merchant payment details are incomplete or invalid. Contact the merchant for assistance.</p></section></main>;
  }

  const amount = (amountMinor / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const expires = new Date(String(link.expires_at)).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
  });
  // Use the broadly compatible UPI intent fields. Keep the gateway order
  // reference in the transaction note instead of the optional "tr" field,
  // which some UPI apps reject for merchant QR intents.
  const transactionNote = [String(link.description || "").trim(), orderRef]
    .filter(Boolean).join(" · ").slice(0, 80);
  const upiUri = "upi://pay?" + new URLSearchParams({
    pa: upiId,
    pn: merchantName,
    am: (amountMinor / 100).toFixed(2),
    cu: "INR",
    tn: transactionNote
  }).toString();

  return (
    <main className={`premium-checkout-page theme-${theme}`}>
      <SandboxUpiButton
        theme={theme}
        merchantName={merchantName}
        merchantId={String(link.public_merchant_id || "—")}
        description={String(link.description || "")}
        customerName={String(link.customer_name || "")}
        expires={expires}
        upiUri={upiUri}
        upiId={upiId}
        amount={amount}
        orderRef={orderRef}
        token={token}
      />
    </main>
  );
}
