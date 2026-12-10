import { NextResponse } from "next/server";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";
import { encryptSecret, decryptSecret, signCheckoutToken } from "@/lib/crypto";
import { getTurso } from "@/lib/turso";
import { getPlanLimit, SUBSCRIPTION_PLANS, type PlanCode } from "@/lib/plans";
import { isAdminIdentity } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(error: unknown) {
  const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Merchant payment-link request failed:", error);
  return NextResponse.json(
    { error: unauthorized ? "Please sign in again." : "The payment-link request could not be completed." },
    { status: unauthorized ? 401 : 500 }
  );
}

function appOrigin(request: Request) {
  const configured = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("APP_BASE_URL must use HTTPS.");
    return url.origin;
  }
  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const result = await getTurso().execute({
      sql: `SELECT id, token_ciphertext, order_ref, amount_minor, currency, customer_name, description,
                   status, payment_status, expires_at, created_at
            FROM payment_links WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT 100`,
      args: [identity.uid]
    });
    const origin = appOrigin(request);
    const merchantResult = await getTurso().execute({ sql: "SELECT upi_id, payment_merchant_name FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
    const merchantProfile = merchantResult.rows[0];
    const usageResult = await getTurso().execute({
      sql: "SELECT payment_links_created FROM merchant_monthly_usage WHERE merchant_uid = ? AND month_key = strftime('%Y-%m','now') LIMIT 1",
      args: [identity.uid]
    });
    const monthlyUsed = Number(usageResult.rows[0]?.payment_links_created ?? 0);
    const subscriptionResult = await getTurso().execute({
      sql: "SELECT plan_code FROM merchant_subscriptions WHERE merchant_uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const planCode = String(subscriptionResult.rows[0]?.plan_code || "free") as PlanCode;
    const plan = SUBSCRIPTION_PLANS[planCode] || SUBSCRIPTION_PLANS.free;
    const monthlyLimit = isAdminIdentity(identity) ? 1000000 : getPlanLimit(planCode);
    const links = result.rows.map((row) => {
      const expired = String(row.status) === "active" && Date.parse(String(row.expires_at)) <= Date.now();
      const status = expired ? "expired" : String(row.status);
      if (expired) {
        void getTurso().execute({
          sql: "UPDATE payment_links SET status = 'expired', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ? AND status = 'active'",
          args: [String(row.id), identity.uid]
        }).catch((error) => console.error("Could not mark payment link expired:", error));
      }
      const token = decryptSecret(String(row.token_ciphertext));
      return {
        id: String(row.id),
        orderRef: String(row.order_ref || ""),
        url: `${origin}/checkout/${token}?sig=${signCheckoutToken(token)}`,
        amountMinor: Number(row.amount_minor),
        currency: String(row.currency),
        customerName: String(row.customer_name || ""),
        description: String(row.description || ""),
        status,
        paymentStatus: String(row.payment_status || "pending"),
        expiresAt: String(row.expires_at),
        createdAt: String(row.created_at)
      };
    });
    return NextResponse.json({ links, merchantUpiId: String(merchantProfile?.upi_id || ""), merchantName: String(merchantProfile?.payment_merchant_name || ""), plan: { code: isAdminIdentity(identity) ? "premium" : planCode, name: isAdminIdentity(identity) ? "Premium (Admin)" : plan.name, monthlyLimit, monthlyUsed, monthlyRemaining: Math.max(0, monthlyLimit - monthlyUsed), platformCommission: "0%" } }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json().catch(() => ({})) as {
      amountMinor?: unknown; customerName?: unknown; description?: unknown; expiresAt?: unknown;
    };
    if (typeof body.amountMinor !== "number" || !Number.isSafeInteger(body.amountMinor) ||
        body.amountMinor < 100 || body.amountMinor > 100000000) {
      return NextResponse.json({ error: "Enter an amount from ₹1 to ₹10,00,000." }, { status: 400 });
    }
    const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (customerName.length > 100 || description.length > 120) {
      return NextResponse.json({ error: "Customer name or description is too long." }, { status: 400 });
    }
    const expiresAt = typeof body.expiresAt === "string" && body.expiresAt.trim()
      ? new Date(body.expiresAt)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() < Date.now() + 5 * 60 * 1000 ||
        expiresAt.getTime() > Date.now() + 30 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: "Expiry must be between 5 minutes and 30 days from now." }, { status: 400 });
    }

    const merchant = await getTurso().execute({
      sql: "SELECT public_merchant_id, payment_merchant_name, upi_id FROM merchants WHERE uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const profile = merchant.rows[0];
    if (!profile || !String(profile.payment_merchant_name || "").trim()) {
      return NextResponse.json({ error: "Set your merchant display name before creating a payment link." }, { status: 409 });
    }
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(String(profile.upi_id || "").trim())) {
      return NextResponse.json({ error: "Add a valid merchant UPI ID in UPI Details before creating a payment link." }, { status: 409 });
    }

    const subscriptionResult = await getTurso().execute({
      sql: "SELECT plan_code FROM merchant_subscriptions WHERE merchant_uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const planCode = String(subscriptionResult.rows[0]?.plan_code || "free") as PlanCode;
    const monthlyLimit = isAdminIdentity(identity) ? 1000000 : getPlanLimit(planCode);

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const id = randomUUID();
    const orderRef = `MBG-${randomBytes(5).toString("hex").toUpperCase()}`;
    // Select a randomized 1–10 paise adjustment inside the write transaction,
    // checking active pending links to avoid duplicate payable amounts.
    let payableAmountMinor = body.amountMinor + randomInt(1, 11);
    if (payableAmountMinor > 100000000) {
      return NextResponse.json({ error: "The amount plus the random paise adjustment exceeds the ₹10,00,000 limit." }, { status: 400 });
    }
    const db = getTurso();
    const tx = await db.transaction("write");
    try {
      const quota = await tx.execute({
        sql: `INSERT INTO merchant_monthly_usage (merchant_uid, month_key, payment_links_created)
              VALUES (?, strftime('%Y-%m','now'), 1)
              ON CONFLICT(merchant_uid, month_key) DO UPDATE
              SET payment_links_created = payment_links_created + 1
              WHERE payment_links_created < ?
              RETURNING payment_links_created`,
        args: [identity.uid, monthlyLimit]
      });
      if (quota.rows.length === 0) {
        await tx.rollback();
        return NextResponse.json({
          error: `${SUBSCRIPTION_PLANS[planCode]?.name || "Current"} plan limit reached: ${monthlyLimit} payment links per calendar month. Your allowance resets next month.`
        }, { status: 429 });
      }
      const activeAmounts = await tx.execute({
        sql: "SELECT amount_minor FROM payment_links WHERE merchant_uid=? AND status='active' AND payment_status IN ('pending','pending_verification','needs_review') AND expires_at>? AND amount_minor BETWEEN ? AND ?",
        args: [identity.uid, new Date().toISOString(), body.amountMinor + 1, body.amountMinor + 10]
      });
      const occupiedAmounts = new Set(activeAmounts.rows.map(row => Number(row.amount_minor)));
      const firstAdjustment = randomInt(1, 11);
      let selectedAmount = 0;
      for (let offset = 0; offset < 10; offset++) {
        const adjustment = ((firstAdjustment - 1 + offset) % 10) + 1;
        const candidate = body.amountMinor + adjustment;
        if (!occupiedAmounts.has(candidate)) {
          selectedAmount = candidate;
          break;
        }
      }
      if (!selectedAmount) {
        await tx.rollback();
        return NextResponse.json({
          error: "All 10 unique paise adjustments are currently in use for this amount. Try again after an existing payment link is paid, cancelled or expired."
        }, { status: 409 });
      }
      payableAmountMinor = selectedAmount;
      await tx.execute({
        sql: `INSERT INTO payment_links
          (id, merchant_uid, token_hash, token_ciphertext, order_ref, amount_minor, currency, customer_name, description, status, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, 'active', ?)`,
        args: [id, identity.uid, tokenHash, encryptSecret(token), orderRef, payableAmountMinor, customerName, description, expiresAt.toISOString()]
      });
      // The order and its checkout link are created atomically. Amounts are persisted in paise.
      await tx.execute({
        sql: `INSERT INTO payment_orders
          (id, merchant_uid, provider_code, provider_order_id, amount_minor, currency, status, expires_at)
          VALUES (?, ?, 'upi_intent', ?, ?, 'INR', 'pending', ?)`,
        args: [id, identity.uid, orderRef, payableAmountMinor, expiresAt.toISOString()]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
    return NextResponse.json({
      link: {
        id, orderRef, url: `${appOrigin(request)}/checkout/${token}?sig=${signCheckoutToken(token)}`,
        amountMinor: payableAmountMinor, baseAmountMinor: body.amountMinor, extraPaise: payableAmountMinor - body.amountMinor, currency: "INR", customerName, description,
        status: "active", paymentStatus: "pending", expiresAt: expiresAt.toISOString()
      },
      merchantUpiId: String(profile.upi_id).trim(),
      merchantName: String(profile.payment_merchant_name).trim(),
      mode: "upi_intent_pending_verification",
      paymentInitiated: false
    }, { status: 201 });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { id?: unknown };
    if (typeof body.id !== "string" || body.id.length > 80) {
      return NextResponse.json({ error: "A valid payment-link ID is required." }, { status: 400 });
    }
    const result = await getTurso().execute({
      sql: "UPDATE payment_links SET status = 'cancelled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ? AND status = 'active'",
      args: [body.id, identity.uid]
    });
    return NextResponse.json({ ok: true, cancelled: Number(result.rowsAffected) > 0 });
  } catch (error) { return fail(error); }
}
