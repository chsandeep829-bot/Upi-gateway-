import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

const allowedStatuses = new Set(["created", "pending", "processing", "succeeded", "paid", "failed", "cancelled", "refunded", "test_created"]);

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 25);
    const rawOffset = Number(url.searchParams.get("offset") || 0);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;
    const offset = Number.isInteger(rawOffset) ? Math.min(Math.max(rawOffset, 0), 1000000) : 0;
    const search = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const status = (url.searchParams.get("status") || "").trim().toLowerCase();
    if (status && !allowedStatuses.has(status)) {
      return NextResponse.json({ error: "Unsupported transaction status filter." }, { status: 400 });
    }

    const where = ["t.merchant_uid = ?"];
    const args: (string | number)[] = [identity.uid];
    if (status) {
      where.push("LOWER(t.status) = ?");
      args.push(status);
    }
    if (search) {
      where.push("(t.id LIKE ? ESCAPE '\\' OR t.order_id LIKE ? ESCAPE '\\' OR COALESCE(t.provider_transaction_id, '') LIKE ? ESCAPE '\\' OR COALESCE(o.provider_order_id, '') LIKE ? ESCAPE '\\')");
      const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      args.push(pattern, pattern, pattern, pattern);
    }
    const whereSql = where.join(" AND ");
    const db = getTurso();
    const [result, countResult] = await Promise.all([
      db.execute({
        sql: `SELECT t.id, t.order_id, t.provider_transaction_id, t.amount_minor, t.currency,
                     t.status, t.created_at, o.provider_code, o.provider_order_id
              FROM transactions t
              INNER JOIN payment_orders o ON o.id = t.order_id
              WHERE ${whereSql}
              ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
        args: [...args, limit, offset]
      }),
      db.execute({
        sql: `SELECT COUNT(*) AS total
              FROM transactions t
              INNER JOIN payment_orders o ON o.id = t.order_id
              WHERE ${whereSql}`,
        args
      })
    ]);
    const total = Number(countResult.rows[0]?.total || 0);
    return NextResponse.json({
      transactions: result.rows,
      pagination: { limit, offset, total, hasMore: offset + result.rows.length < total }
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load transactions." }, { status: unauthorized ? 401 : 500 });
  }
}
