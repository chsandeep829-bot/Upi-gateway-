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
    await db.execute({
      sql: `UPDATE merchant_subscriptions
            SET pending_plan_code = ?, pending_billing_cycle = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE merchant_uid = ?`,
      args: [planCode as PlanCode, billingCycle as BillingCycle, identity.uid]
    });
    const selected = SUBSCRIPTION_PLANS[planCode as PlanCode];
    const price = billingCycle === "yearly" ? selected.yearlyPrice : selected.monthlyPrice;
    return NextResponse.json({
      ok: true,
      status: "pending",
      message: "Your plan request is saved. Paid features will remain locked until a supported subscription payment is confirmed and the plan is activated.",
      requestedPlan: selected.name,
      billingCycle,
      priceInr: price
    }, { status: 202 });
  } catch (error) { return fail(error); }
}
