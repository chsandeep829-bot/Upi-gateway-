import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const status = (url.searchParams.get("status") || "").toLowerCase();
    if (status && !["pending", "needs_review", "paid", "failed"].includes(status)) {
      return NextResponse.json({ error: "Status must be pending, needs_review, paid or failed." }, { status: 400 });
    }
    const rawLimit = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
    const clauses = ["p.merchant_uid = ?"];
    const args: (string | number)[] = [identity.uid];
    if (status) { clauses.push("(CASE WHEN p.reconciliation_status = 'needs_review' THEN 'needs_review' ELSE p.payment_status END) = ?"); args.push(status); }
    const [orders, totals] = await Promise.all([
      getTurso().execute({
        sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.payment_status,
                     p.provider_transaction_id, p.paid_at, p.last_reconciled_at, p.reconciliation_status, p.review_reason, p.refund_status,
                     p.description, p.customer_name, p.created_at, p.expires_at,
                     o.provider_code, o.provider_order_id
              FROM payment_links p LEFT JOIN payment_orders o ON o.id = p.id
              WHERE ${clauses.join(" AND ")} ORDER BY p.created_at DESC LIMIT ?`,
        args: [...args, limit]
      }),
      getTurso().execute({
        sql: "SELECT CASE WHEN reconciliation_status = 'needs_review' THEN 'needs_review' ELSE payment_status END AS payment_status, COUNT(*) AS count, COALESCE(SUM(amount_minor), 0) AS amount_minor FROM payment_links WHERE merchant_uid = ? GROUP BY CASE WHEN reconciliation_status = 'needs_review' THEN 'needs_review' ELSE payment_status END",
        args: [identity.uid]
      })
    ]);
    return NextResponse.json({
      orders: orders.rows.map(row => ({
        id: String(row.id), orderRef: String(row.order_ref || ""),
        amountMinor: Number(row.amount_minor), currency: String(row.currency),
        status: String(row.reconciliation_status === "needs_review" ? "needs_review" : (row.payment_status || "pending")),
        reviewReason: row.review_reason ? String(row.review_reason) : null,
        refundStatus: String(row.refund_status || "none"),
        providerCode: row.provider_code ? String(row.provider_code) : "upi_intent",
        providerTransactionId: row.provider_transaction_id ? String(row.provider_transaction_id) : null,
        paidAt: row.paid_at ? String(row.paid_at) : null,
        lastReconciledAt: row.last_reconciled_at ? String(row.last_reconciled_at) : null,
        description: String(row.description || ""), customerName: String(row.customer_name || ""),
        createdAt: String(row.created_at), expiresAt: String(row.expires_at)
      })),
      summary: Object.fromEntries(totals.rows.map(row => [String(row.payment_status || "pending"), {
        count: Number(row.count), amountMinor: Number(row.amount_minor)
      }]))
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    if (!unauthorized) console.error("Merchant reconciliation lookup failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load order reconciliation." }, { status: unauthorized ? 401 : 500 });
  }
}
