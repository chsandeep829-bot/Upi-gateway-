import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { amountToPaise, verifyMivoPaySignature } from "@/lib/mivopay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 64 * 1024) return new NextResponse("payload too large", { status: 413 });
  const signature = request.headers.get("X-Flient-Signature") || "";
  try {
    if (!verifyMivoPaySignature(rawBody, signature)) return new NextResponse("bad signature", { status: 401 });
  } catch {
    return new NextResponse("webhook is not configured", { status: 503 });
  }

  let event: Record<string, unknown>;
  try { event = JSON.parse(rawBody) as Record<string, unknown>; }
  catch { return new NextResponse("invalid JSON", { status: 400 }); }

  const headerEvent = request.headers.get("X-Flient-Event");
  if (event.event !== "payment.success" || (headerEvent && headerEvent !== "payment.success")) {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (event.status !== "paid" || typeof event.order_id !== "string" || !event.order_id || typeof event.amount === "undefined") {
    return new NextResponse("invalid payment event", { status: 400 });
  }

  let paidAmount: number;
  try { paidAmount = amountToPaise(event.amount); }
  catch { return new NextResponse("invalid amount", { status: 400 }); }

  const db = getTurso();
  const found = await db.execute({
    sql: `SELECT p.id, p.merchant_uid, p.amount_minor, p.gateway_amount_minor, p.gateway_payment_order_id,
                 p.gateway_utr, p.verification_status, p.gateway_order_id, o.amount_minor AS order_amount_minor
          FROM payment_links p
          LEFT JOIN payment_orders o ON o.id = p.gateway_payment_order_id
          WHERE p.gateway_order_id = ? LIMIT 1`,
    args: [event.order_id]
  });
  const link = found.rows[0];
  if (!link) return NextResponse.json({ received: true, ignored: true });

  const expectedAmount = Number(link.gateway_amount_minor ?? link.order_amount_minor ?? 0);
  if (!Number.isSafeInteger(expectedAmount) || expectedAmount !== paidAmount || !link.gateway_payment_order_id) {
    console.error("MivoPay webhook amount/order mismatch for order:", event.order_id);
    return new NextResponse("payment details mismatch", { status: 409 });
  }

  const utr = typeof event.utr === "string" ? event.utr.slice(0, 100) : "";
  const paidAt = typeof event.paid_at === "number" ? event.paid_at : Math.floor(Date.now() / 1000);
  const tx = await db.transaction("write");
  try {
    const current = await tx.execute({
      sql: "SELECT verification_status FROM payment_links WHERE id=? LIMIT 1",
      args: [String(link.id)]
    });
    if (String(current.rows[0]?.verification_status) !== "PAID_PROVIDER") {
      await tx.execute({
        sql: `UPDATE payment_links SET verification_status='PAID_PROVIDER', gateway_utr=?, gateway_paid_at=?,
                matched_at=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND gateway_order_id=?`,
        args: [utr, paidAt, paidAt, String(link.id), event.order_id]
      });
      await tx.execute({
        sql: "UPDATE payment_orders SET status='paid', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND merchant_uid=?",
        args: [String(link.gateway_payment_order_id), String(link.merchant_uid)]
      });
      await tx.execute({
        sql: `INSERT INTO transactions (id, merchant_uid, order_id, provider_transaction_id, amount_minor, currency, status, provider_payload_json)
              SELECT ?, ?, ?, ?, ?, 'INR', 'paid', ?
              WHERE NOT EXISTS (SELECT 1 FROM transactions WHERE order_id=? AND status='paid')`,
        args: [randomUUID(), String(link.merchant_uid), String(link.gateway_payment_order_id), utr || event.order_id,
          paidAmount, JSON.stringify({ event: "payment.success", order_id: event.order_id, paid_at: paidAt, paid_via: event.paid_via ?? null }),
          String(link.gateway_payment_order_id)]
      });
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    console.error("MivoPay webhook persistence failed:", error);
    return new NextResponse("temporary persistence error", { status: 500 });
  }
  return NextResponse.json({ received: true });
}
