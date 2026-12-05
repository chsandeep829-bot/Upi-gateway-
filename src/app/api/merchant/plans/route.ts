import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";
import { getTurso } from "@/lib/turso";
import { getPlan, PLAN_CATALOG, type BillingCycle } from "@/lib/plans";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const result = await getTurso().execute({
      sql: "SELECT id, plan_code, billing_cycle, quoted_price_inr, status, created_at FROM merchant_plan_requests WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    return NextResponse.json({
      plans: PLAN_CATALOG,
      currentPlan: { code: "free", name: "Free", status: "active", billingCycle: null },
      latestRequest: row ? {
        id: String(row.id), planCode: String(row.plan_code), billingCycle: String(row.billing_cycle),
        quotedPriceInr: Number(row.quoted_price_inr), status: String(row.status), createdAt: String(row.created_at)
      } : null,
      billingStatus: "not_configured"
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    console.error("Plan catalogue request failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load plans." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const body = await request.json().catch(() => ({})) as { planCode?: unknown; billingCycle?: unknown };
    const planCode = typeof body.planCode === "string" ? body.planCode : "";
    const billingCycle = body.billingCycle as BillingCycle;
    const plan = getPlan(planCode);
    if (!plan || !["starter", "growth", "business_pro"].includes(planCode)) {
      return NextResponse.json({ error: "Choose a supported paid plan." }, { status: 400 });
    }
    if (billingCycle !== "monthly" && billingCycle !== "yearly") {
      return NextResponse.json({ error: "Choose monthly or yearly billing." }, { status: 400 });
    }
    const price = billingCycle === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
    if (typeof price !== "number" || price <= 0) {
      return NextResponse.json({ error: "This plan requires a custom quote." }, { status: 400 });
    }
    const db = getTurso();
    const pending = await db.execute({
      sql: "SELECT id FROM merchant_plan_requests WHERE merchant_uid = ? AND status = 'pending' LIMIT 1",
      args: [identity.uid]
    });
    if (pending.rows.length) {
      return NextResponse.json({ error: "You already have a plan request awaiting review." }, { status: 409 });
    }
    const id = randomUUID();
    await db.execute({
      sql: "INSERT INTO merchant_plan_requests (id, merchant_uid, plan_code, billing_cycle, quoted_price_inr) VALUES (?, ?, ?, ?, ?)",
      args: [id, identity.uid, planCode, billingCycle, price]
    });
    return NextResponse.json({
      ok: true, request: { id, planCode, billingCycle, quotedPriceInr: price, status: "pending" },
      message: "Plan request submitted for review. No payment was collected and your account remains on Free."
    }, { status: 201 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    console.error("Plan request failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not submit your plan request." }, { status: unauthorized ? 401 : 500 });
  }
}
