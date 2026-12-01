import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 25);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;
    const result = await getTurso().execute({
      sql: `SELECT t.id, t.order_id, t.provider_transaction_id, t.amount_minor, t.currency,
                   t.status, t.created_at, o.provider_code, o.provider_order_id
            FROM transactions t
            INNER JOIN payment_orders o ON o.id = t.order_id
            WHERE t.merchant_uid = ?
            ORDER BY t.created_at DESC LIMIT ?`,
      args: [identity.uid, limit]
    });
    return NextResponse.json({ transactions: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load transactions." }, { status: unauthorized ? 401 : 500 });
  }
}
