import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { isAdminIdentity } from "@/lib/admin";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    if (!isAdminIdentity(identity)) return NextResponse.json({ error: "Admin access only." }, { status: 403 });
    const db = getTurso();
    await db.execute({
      sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid, plan_code, billing_cycle, status) VALUES (?, 'business', 'monthly', 'active')",
      args: [identity.uid]
    });
    await db.execute({
      sql: "UPDATE merchant_subscriptions SET plan_code = 'business', status = 'active', pending_plan_code = NULL, pending_billing_cycle = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ?",
      args: [identity.uid]
    });
    const [users, links, paid, recent] = await Promise.all([
      db.execute({ sql: "SELECT COUNT(*) AS total FROM merchants" }),
      db.execute({ sql: "SELECT COUNT(*) AS total FROM payment_links" }),
      db.execute({ sql: "SELECT COUNT(*) AS total FROM payment_links WHERE payment_status = 'paid'" }),
      db.execute({
        sql: `SELECT m.uid, m.business_name, m.contact_email, m.created_at,
                     COALESCE(s.plan_code, 'free') AS plan_code,
                     COUNT(p.id) AS payment_links_count
              FROM merchants m
              LEFT JOIN merchant_subscriptions s ON s.merchant_uid = m.uid
              LEFT JOIN payment_links p ON p.merchant_uid = m.uid
              GROUP BY m.uid, m.business_name, m.contact_email, m.created_at, s.plan_code
              ORDER BY m.created_at DESC LIMIT 100`
      })
    ]);
    return NextResponse.json({
      metrics: {
        totalUsers: Number(users.rows[0]?.total || 0),
        totalPaymentLinks: Number(links.rows[0]?.total || 0),
        paidOrders: Number(paid.rows[0]?.total || 0)
      },
      users: recent.rows.map(row => ({
        uid: String(row.uid),
        businessName: String(row.business_name || "—"),
        email: String(row.contact_email || "—"),
        createdAt: String(row.created_at || ""),
        plan: String(row.plan_code || "free"),
        paymentLinks: Number(row.payment_links_count || 0)
      }))
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    if (!unauthorized) console.error("Admin dashboard request failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load admin dashboard." }, { status: unauthorized ? 401 : 500 });
  }
}
