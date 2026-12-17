import { createHash } from "node:crypto";
import { verifyCheckoutTokenSignature } from "@/lib/crypto";
import { notFound } from "next/navigation";
import { getTurso } from "@/lib/turso";
import SandboxUpiButton from "./SandboxUpiButton";
import RazorpayCheckoutButton from "@/components/razorpay-checkout-button";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHECKOUT_THEMES = ["cricket","purple-bloom","royal-gold","neon-shield","forest","heritage","cosmic","black-gold","aurora","festive"] as const;
type CheckoutTheme = typeof CHECKOUT_THEMES[number];

export default async function CheckoutPage({
  params,
  searchParams
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ theme?: string; sig?: string }>;
}) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const signature = typeof query.sig === "string" ? query.sig : "";
  // New links must carry a valid server-generated signature. Missing signatures
  // remain accepted only for previously issued legacy links during migration.
  if (signature && !verifyCheckoutTokenSignature(token, signature)) notFound();

  const theme: CheckoutTheme = CHECKOUT_THEMES.includes(query.theme as CheckoutTheme)
    ? query.theme as CheckoutTheme
    : "royal-gold";

  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) notFound();

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const result = await getTurso().execute({
    sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.customer_name, p.description,
                 p.status, p.payment_status, p.expires_at,
                 m.payment_merchant_name, m.upi_id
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
    const isPremiumOrder = String(link.description || "").startsWith("PREMIUM_SUBSCRIPTION|");
    return <main className="shell"><section className="payment-not-found"><h1>Payment link unavailable</h1><p>This link has expired or has been cancelled. {isPremiumOrder ? "Return to Premium plans to create a new order." : "Contact the merchant for a new link."}</p>{isPremiumOrder && <a className="submit-button" href="/?view=premium">Return to Premium plans</a>}</section></main>;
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
  // Put the unique order reference first: UPI apps may truncate transaction notes.
  // Do not put internal PREMIUM_SUBSCRIPTION metadata or the merchant UID in the note.
  const shortDescription = String(link.description || "").trim()
    .replace(/^PREMIUM_SUBSCRIPTION\\|plan=(starter|growth|business)\\|cycle=(monthly|yearly)\\|uid=[A-Za-z0-9_-]+$/, "Premium subscription");
  const transactionNote = [`Order ${orderRef}`, shortDescription]
    .filter(Boolean).join(" · ").slice(0, 80);
  const upiQuery = new URLSearchParams({
    pa: upiId,
    pn: merchantName,
    am: (amountMinor / 100).toFixed(2),
    cu: "INR",
    tr: orderRef,
    tn: transactionNote
  }).toString();
  // Keep the UPI VPA separator literal. Some UPI app handoff parsers display
  // an encoded "%40" as part of the payee ID instead of decoding it.
  const qrUpiUri = "upi://pay?" + upiQuery;
  const upiUri = "upi://pay?" + upiQuery.replace(
    /(^|&)pa=([^&]*)/,
    (_match, prefix, value) => prefix + value.replace(/%40/gi, "@")
  );

  const razorpayKeyId = process.env.RAZORPAY_KEY_ID || "";

  return (
    <main className={`premium-checkout-page theme-${theme}`}>
      <SandboxUpiButton
        theme={theme}
        merchantName={merchantName}
        description={shortDescription}
        customerName={String(link.customer_name || "")}
        expires={expires}
        upiUri={upiUri}
        qrUpiUri={qrUpiUri}
        upiId={upiId}
        amount={amount}
        orderRef={orderRef}
        token={token}
        isPremium={String(link.description || "").startsWith("PREMIUM_SUBSCRIPTION|")}
        googlePayMcc={process.env.GOOGLE_PAY_MCC || ""}
      />
      {razorpayKeyId.startsWith("rzp_live_") && (
        <RazorpayCheckoutButton
          token={token}
          keyId={razorpayKeyId}
          amountMinor={amountMinor}
          merchantName={merchantName}
          customerName={String(link.customer_name || "")}
        />
      )}
    </main>
  );
}
