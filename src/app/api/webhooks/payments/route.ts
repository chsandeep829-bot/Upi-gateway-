import { NextResponse } from "next/server";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PaymentEvent = {
  eventId?: unknown; eventType?: unknown; orderRef?: unknown;
  amountMinor?: unknown; currency?: unknown; transactionId?: unknown;
};

function validSignature(rawBody: string, supplied: string, secret: string) {
  const normalized = supplied.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const actual = Buffer.from(normalized, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Generic signed-PSP webhook adapter. Adapt signature parsing and event mapping
 * to the selected PSP's official documentation before production use.
 */
export async function POST(request: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Payment webhook is not configured." }, { status: 503 });
  const rawBody = await request.text();
  if (rawBody.length > 64 * 1024) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  if (!validSignature(rawBody, request.headers.get("x-payment-signature") || "", secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: PaymentEvent;
  try { event = JSON.parse(rawBody) as PaymentEvent; }
  catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }

  const eventId = typeof event.eventId === "string" ? event.eventId.trim() : "";
  const eventType = typeof event.eventType === "string" ? event.eventType.trim().toLowerCase() : "";
  const orderRef = typeof event.orderRef === "string" ? event.orderRef.trim() : "";
  const transactionId = typeof event.transactionId === "string" ? event.transactionId.trim() : "";
  const amountMinor = event.amountMinor;
  const currency = typeof event.currency === "string" ? event.currency.toUpperCase() : "";
  const providerCode = (process.env.PAYMENT_PROVIDER_CODE || "configured_psp").toLowerCase();

  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(eventId) || !/^[A-Za-z0-9_-]{4,80}$/.test(orderRef) ||
      !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 1 || currency !== "INR" ||
      !["payment.succeeded", "payment.failed", "payment.pending"].includes(eventType) ||
      (eventType === "payment.succeeded" && !transactionId)) {
    return NextResponse.json({ error: "Webhook fields are missing or invalid." }, { status: 400 });
  }

  try {
    const db = getTurso();
    const orderResult = await db.execute({
      sql: `SELECT o.id, o.merchant_uid, o.amount_minor, o.currency, o.status, p.id AS payment_link_id
            FROM payment_orders o JOIN payment_links p ON p.id = o.id
            WHERE o.provider_order_id = ? AND p.order_ref = ? LIMIT 1`,
      args: [orderRef, orderRef]
    });
    const order = orderResult.rows[0];
    if (!order) return NextResponse.json({ error: "Order reference not found." }, { status: 404 });
    if (Number(order.amount_minor) !== Number(amountMinor) || String(order.currency) !== currency) {
      return NextResponse.json({ error: "Webhook amount or currency does not match the order." }, { status: 409 });
    }

    const tx = await db.transaction("write");
    try {
      const inserted = await tx.execute({
        sql: "INSERT OR IGNORE INTO payment_reconciliation_events (provider_code, provider_event_id, order_ref, event_type) VALUES (?, ?, ?, ?)",
        args: [providerCode, eventId, orderRef, eventType]
      });
      if (Number(inserted.rowsAffected) === 0) {
        await tx.commit();
        return NextResponse.json({ ok: true, duplicate: true });
      }
      if (String(order.status) !== "paid") {
        const nextStatus = eventType === "payment.succeeded" ? "paid" : eventType === "payment.failed" ? "failed" : "pending";
        const now = new Date().toISOString();
        await tx.execute({
          sql: "UPDATE payment_orders SET status = ?, provider_code = ?, updated_at = ? WHERE id = ? AND status != 'paid'",
          args: [nextStatus, providerCode, now, String(order.id)]
        });
        await tx.execute({
          sql: `UPDATE payment_links
                SET payment_status = ?, provider_transaction_id = CASE WHEN ? = 'paid' THEN ? ELSE provider_transaction_id END,
                    paid_at = CASE WHEN ? = 'paid' THEN ? ELSE paid_at END,
                    last_reconciled_at = ?, updated_at = ?
                WHERE id = ? AND payment_status != 'paid'`,
          args: [nextStatus, nextStatus, transactionId || null, nextStatus, now, now, now, String(order.payment_link_id)]
        });
        if (eventType !== "payment.pending") {
          await tx.execute({
            sql: `INSERT OR IGNORE INTO transactions
              (id, merchant_uid, order_id, provider_transaction_id, amount_minor, currency, status, provider_payload_json)
              VALUES (?, ?, ?, ?, ?, 'INR', ?, ?)`,
            args: [randomUUID(), String(order.merchant_uid), String(order.id), transactionId || null,
              Number(order.amount_minor), nextStatus, JSON.stringify({ providerCode, eventId, eventType })]
          });
        }
      }
      await tx.commit();
      return NextResponse.json({ ok: true, reconciled: true });
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("Payment webhook reconciliation failed:", error);
    return NextResponse.json({ error: "Could not reconcile payment event." }, { status: 500 });
  }
}
