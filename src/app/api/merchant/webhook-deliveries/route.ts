import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const statuses = new Set(["pending", "sending", "retrying", "delivered", "failed", "paused"]);

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 25);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 25;
    const status = (url.searchParams.get("status") || "").trim().toLowerCase();
    if (status && !statuses.has(status)) {
      return NextResponse.json({ error: "Unsupported delivery status filter." }, { status: 400 });
    }

    const where = ["d.merchant_uid = ?"];
    const args: (string | number)[] = [identity.uid];
    if (status) {
      where.push("d.status = ?");
      args.push(status);
    }
    const result = await getTurso().execute({
      sql: `SELECT d.id, d.event_id, d.status, d.attempts, d.last_http_status,
                   d.last_error, d.delivered_at, d.next_attempt_at, d.created_at,
                   e.event_type, e.order_ref, e.amount_minor, e.currency
            FROM webhook_deliveries d
            INNER JOIN webhook_events e ON e.event_id = d.event_id
            WHERE ${where.join(" AND ")}
            ORDER BY d.created_at DESC
            LIMIT ?`,
      args: [...args, limit]
    });
    return NextResponse.json({ deliveries: result.rows }, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json(
      { error: unauthorized ? "Please sign in again." : "Could not load webhook delivery history." },
      { status: unauthorized ? 401 : 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
