import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";
import { getTurso } from "@/lib/turso";
import { SUBSCRIPTION_PLANS, type BillingCycle, type PlanCode } from "@/lib/plans";
import { isAdminIdentity } from "@/lib/admin";

export const runtime = "nodejs";

function fail(error: unknown) {
  const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Subscription request failed:", error);
  return NextResponse.json(
    { error: unauthorized ? "Please sign in again." : "The subscription request could not be completed." },
    { status: unauthorized ? 401 : 500 }
  );
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const db = getTurso();
    await db.execute({
      sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid, plan_code, billing_cycle, status) VALUES (?, 'free', 'monthly', 'active')",
      args: [identity.uid]
    });
    if (isAdminIdentity(identity)) {
      await db.execute({
        sql: "UPDATE merchant_subscriptions SET plan_code = 'business', status = 'active', pending_plan_code = NULL, pending_billing_cycle = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ?",
        args: [identity.uid]
      });
    }
    const [subscription, usage] = await Promise.all([
      db.execute({ sql: "SELECT plan_code, billing_cycle, status, pending_plan_code, pending_billing_cycle, current_period_end FROM merchant_subscriptions WHERE merchant_uid = ? LIMIT 1", args: [identity.uid] }),
      db.execute({ sql: "SELECT payment_links_created FROM merchant_monthly_usage WHERE merchant_uid = ? AND month_key = strftime('%Y-%m','now') LIMIT 1", args: [identity.uid] })
    ]);
    const row = subscription.rows[0];
    const admin = isAdminIdentity(identity);
    const planCode = String(row?.plan_code || "free") as PlanCode;
    const plan = SUBSCRIPTION_PLANS[planCode] || SUBSCRIPTION_PLANS.free;
    return NextResponse.json({
      subscription: {
        planCode,
        planName: admin ? "Premium (Admin)" : plan.name,
        billingCycle: String(row?.billing_cycle || "monthly"),
        status: String(row?.status || "active"),
        pendingPlanCode: row?.pending_plan_code ? String(row.pending_plan_code) : null,
        pendingBillingCycle: row?.pending_billing_cycle ? String(row.pending_billing_cycle) : null,
        currentPeriodEnd: row?.current_period_end ? String(row.current_period_end) : null,
        monthlyLinkLimit: admin ? 1000000 : plan.monthlyLinkLimit,
        monthlyLinksUsed: Number(usage.rows[0]?.payment_links_created || 0)
      }
    });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json().catch(() => ({})) as { planCode?: unknown; billingCycle?: unknown };
    const planCode = body.planCode;
    const billingCycle = body.billingCycle;
    if (typeof planCode !== "string" || !["starter", "growth", "business"].includes(planCode)) {
      return NextResponse.json({ error: "Choose a valid paid plan." }, { status: 400 });
    }
    if (billingCycle !== "monthly" && billingCycle !== "yearly") {
      return NextResponse.json({ error: "Choose monthly or yearly billing." }, { status: 400 });
    }
    const db = getTurso();
    await db.execute({
      sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid, plan_code, billing_cycle, status) VALUES (?, 'free', 'monthly', 'active')",
      args: [identity.uid]
    });
    const selected = SUBSCRIPTION_PLANS[planCode as PlanCode];
    const price = billingCycle === "yearly" ? selected.yearlyPrice : selected.monthlyPrice;
    const merchant = await db.execute({ sql: "SELECT payment_merchant_name, upi_id FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
    const profile = merchant.rows[0];
    const upiId = String(profile?.upi_id || "").trim();
    if (!profile || String(profile.payment_merchant_name || "").trim().length < 2 || !/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) {
      return NextResponse.json({ error: "Add your merchant display name and valid UPI ID before purchasing Premium." }, { status: 409 });
    }
    const { createHash, randomBytes, randomUUID } = await import("node:crypto");
    const { encryptSecret, signCheckoutToken } = await import("@/lib/crypto");
    const token = randomBytes(32).toString("base64url");
    const id = randomUUID();
    const orderRef = `MBG-${randomBytes(5).toString("hex").toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const description = `PREMIUM_SUBSCRIPTION|plan=${planCode}|cycle=${billingCycle}|uid=${identity.uid}`;
    const tx = await db.transaction("write");
    try {
      await tx.execute({ sql: `UPDATE merchant_subscriptions SET pending_plan_code=?, pending_billing_cycle=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid=?`, args: [planCode, billingCycle, identity.uid] });
      await tx.execute({ sql: `INSERT INTO payment_links (id,merchant_uid,token_hash,token_ciphertext,order_ref,amount_minor,currency,customer_name,description,status,expires_at)
        VALUES (?,?,?,?,?,?, 'INR', ?, ?, 'active', ?)`, args: [id,identity.uid,tokenHash,encryptSecret(token),orderRef,price*100,String(identity.name || ""),description,expiresAt] });
      await tx.execute({ sql: `INSERT INTO payment_orders (id,merchant_uid,provider_code,provider_order_id,amount_minor,currency,status,expires_at)
        VALUES (?,?,'upi_intent',?,?, 'INR','pending',?)`, args: [id,identity.uid,orderRef,price*100,expiresAt] });
      await tx.commit();
    } catch (error) { await tx.rollback().catch(()=>undefined); throw error; }
    const base = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    return NextResponse.json({
      ok: true, status: "payment_pending", message: "Your Premium checkout is ready. Complete the UPI payment; the selected plan will activate after your server matches the incoming notification to this exact order reference and amount.",
      requestedPlan: selected.name, billingCycle, priceInr: price, orderRef,
      checkoutUrl: `${new URL(base).origin}/checkout/${token}?sig=${signCheckoutToken(token)}`, expiresAt
    }, { status: 201 });
  } catch (error) { return fail(error); }
}
