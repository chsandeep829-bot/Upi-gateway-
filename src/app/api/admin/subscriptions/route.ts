import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { isAdminIdentity } from "@/lib/admin";
import { getTurso } from "@/lib/turso";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin(request: Request) {
  const identity = await verifyFirebaseBearer(request);
  if (!isAdminIdentity(identity)) throw new Error("FORBIDDEN");
  return identity;
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin(request);
    const body = await request.json().catch(() => ({})) as { uid?: unknown; planCode?: unknown; billingCycle?: unknown };
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    const planCode = body.planCode;
    const billingCycle = body.billingCycle === "yearly" ? "yearly" : "monthly";
    if (!uid || uid.length > 128) return NextResponse.json({ error: "A valid target user UID is required." }, { status: 400 });
    if (!["free", "starter", "growth", "business"].includes(String(planCode))) {
      return NextResponse.json({ error: "Choose Free, Starter, Growth or Business." }, { status: 400 });
    }
    const db = getTurso();
    const target = await db.execute({ sql: "SELECT uid FROM merchants WHERE uid = ? LIMIT 1", args: [uid] });
    if (!target.rows.length) return NextResponse.json({ error: "User account was not found. Ask the user to sign in once before granting a plan." }, { status: 404 });
    await db.execute({
      sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid, plan_code, billing_cycle, status) VALUES (?, 'free', 'monthly', 'active')",
      args: [uid]
    });
    await db.execute({
      sql: `UPDATE merchant_subscriptions
            SET plan_code = ?, billing_cycle = ?, status = 'active',
                pending_plan_code = NULL, pending_billing_cycle = NULL,
                current_period_end = NULL,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE merchant_uid = ?`,
      args: [String(planCode), billingCycle, uid]
    });
    await recordAuditEvent(uid, admin.uid, "admin.subscription_granted", { targetUid: uid, planCode, billingCycle });
    return NextResponse.json({ ok: true, uid, planCode, billingCycle, status: "active" });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    const forbidden = error instanceof Error && error.message === "FORBIDDEN";
    if (!unauthorized && !forbidden) console.error("Admin plan grant failed:", error);
    return NextResponse.json(
      { error: unauthorized ? "Please sign in again." : forbidden ? "Admin access only." : "Could not update the user's plan." },
      { status: unauthorized ? 401 : forbidden ? 403 : 500 }
    );
  }
}
