import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return NextResponse.json({ error: "Invalid checkout token." }, { status: 404 });
  }

  try {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const db = getTurso();
    const linkResult = await db.execute({
      sql: `SELECT id, merchant_uid, status, verification_status, matched_at, expires_at
            FROM payment_links WHERE token_hash = ? LIMIT 1`,
      args: [tokenHash]
    });
    const link = linkResult.rows[0];
    if (!link) return NextResponse.json({ error: "Checkout not found." }, { status: 404 });

    const linkStatus = String(link.status);
    const expired = Date.parse(String(link.expires_at)) <= Date.now();
    if (expired && linkStatus === "active") {
      await db.execute({
        sql: "UPDATE payment_links SET status = 'expired', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'active'",
        args: [String(link.id)]
      });
    }

    let status = String(link.verification_status) === "PAID_NOTIF" ? "PAID_NOTIF" : "PENDING";
    if (status === "PENDING" && linkStatus === "active" && !expired) {
      const candidateResult = await db.execute({
        sql: `SELECT e.match_status
              FROM notification_event_candidates c
              INNER JOIN notification_events e
                ON e.event_id = c.event_id AND e.merchant_uid = c.merchant_uid
              WHERE c.merchant_uid = ? AND c.payment_link_id = ?
              ORDER BY e.created_at DESC
              LIMIT 1`,
        args: [String(link.merchant_uid), String(link.id)]
      });
      const candidateStatus = String(candidateResult.rows[0]?.match_status ?? "");
      if (candidateStatus === "AMBIGUOUS" || candidateStatus === "UNMATCHED") status = candidateStatus;
    }

    return NextResponse.json({
      status,
      link_status: expired && linkStatus === "active" ? "expired" : linkStatus,
      matched_at: link.matched_at ?? null,
      settlement_confirmed: false,
      provisional: status === "PAID_NOTIF",
      message: status === "PAID_NOTIF"
        ? "A matching notification was detected. This is provisional only; confirm the payment in the bank or authorized provider account."
        : "No matching notification has been detected. Confirm payment directly with the bank or authorized provider."
    }, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch {
    return NextResponse.json({ error: "Could not check checkout status." }, { status: 500 });
  }
}
