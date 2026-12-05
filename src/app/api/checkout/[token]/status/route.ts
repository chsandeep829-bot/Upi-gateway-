import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { amountToPaise, getMivoPayOrder } from "@/lib/mivopay";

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
      sql: `SELECT id, merchant_uid, status, verification_status, matched_at, expires_at,
                   gateway_order_id, gateway_payment_order_id, gateway_amount_minor, gateway_utr, gateway_paid_at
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

    if (link.gateway_order_id && link.gateway_payment_order_id && String(link.verification_status) !== "PAID_PROVIDER") {
      try {
        const provider = await getMivoPayOrder(String(link.gateway_order_id));
        if (provider.status === "paid") {
          const providerAmount = provider.exact_amount ?? provider.amount;
          const storedAmount = Number(link.gateway_amount_minor);
          if (providerAmount !== undefined && amountToPaise(providerAmount) !== storedAmount) {
            console.error("MivoPay status amount mismatch for order:", String(link.gateway_order_id));
            return NextResponse.json({ error: "Payment amount could not be verified." }, { status: 409 });
          }
          const paidAt = typeof provider.paid_at === "number" ? provider.paid_at : Math.floor(Date.now() / 1000);
          const tx = await db.transaction("write");
          try {
            await tx.execute({
              sql: "UPDATE payment_links SET verification_status='PAID_PROVIDER', gateway_utr=COALESCE(?, gateway_utr), gateway_paid_at=?, matched_at=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND gateway_order_id=? AND verification_status <> 'PAID_PROVIDER'",
              args: [typeof provider.utr === "string" ? provider.utr.slice(0,100) : null, paidAt, paidAt, String(link.id), String(link.gateway_order_id)]
            });
            await tx.execute({
              sql: "UPDATE payment_orders SET status='paid', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND merchant_uid=?",
              args: [String(link.gateway_payment_order_id), String(link.merchant_uid)]
            });
            await tx.execute({
              sql: `INSERT INTO transactions (id, merchant_uid, order_id, provider_transaction_id, amount_minor, currency, status, provider_payload_json)
                    SELECT ?, ?, ?, ?, ?, 'INR', 'paid', ?
                    WHERE NOT EXISTS (SELECT 1 FROM transactions WHERE order_id=? AND status='paid')`,
              args: [randomUUID(), String(link.merchant_uid), String(link.gateway_payment_order_id),
                typeof provider.utr === "string" ? provider.utr.slice(0,100) : String(link.gateway_order_id),
                storedAmount, JSON.stringify({ source: "mivopay_status_api", order_id: link.gateway_order_id, paid_at: paidAt }),
                String(link.gateway_payment_order_id)]
            });
            await tx.commit();
          } catch (error) {
            await tx.rollback().catch(() => undefined);
            throw error;
          }
          return NextResponse.json({
            status: "PAID_PROVIDER",
            link_status: linkStatus,
            matched_at: paidAt,
            settlement_confirmed: true,
            provisional: false,
            message: "Payment successfully verified by MivoPay."
          }, { headers: { "Cache-Control": "no-store, max-age=0" } });
        }
        if (provider.status === "expired") {
          return NextResponse.json({
            status: "EXPIRED", link_status: linkStatus, settlement_confirmed: false,
            provisional: false, message: "The MivoPay payment order has expired."
          }, { headers: { "Cache-Control": "no-store, max-age=0" } });
        }
      } catch (error) {
        console.error("MivoPay status lookup failed:", error instanceof Error ? error.message : "unknown error");
      }
    }

    if (String(link.verification_status) === "PAID_PROVIDER") {
      return NextResponse.json({
        status: "PAID_PROVIDER", link_status: linkStatus, matched_at: link.gateway_paid_at ?? link.matched_at,
        settlement_confirmed: true, provisional: false, message: "Payment successfully verified by MivoPay."
      }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    }

    let status = String(link.verification_status) === "PAID_NOTIF" ? "PAID_NOTIF" : "PENDING";
    if (status === "PENDING" && linkStatus === "active" && !expired) {
      const candidateResult = await db.execute({
        sql: `SELECT e.match_status FROM notification_event_candidates c
              INNER JOIN notification_events e ON e.event_id = c.event_id AND e.merchant_uid = c.merchant_uid
              WHERE c.merchant_uid = ? AND c.payment_link_id = ?
              ORDER BY e.created_at DESC LIMIT 1`,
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
        ? "A matching notification was detected, but it is not payment proof."
        : "Awaiting confirmation from MivoPay."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not check checkout status." }, { status: 500 });
  }
}
