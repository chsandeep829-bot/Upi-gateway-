import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PaymentEvent = {
  eventId?: unknown; eventType?: unknown; orderRef?: unknown; amountMinor?: unknown;
  currency?: unknown; transactionId?: unknown; providerCode?: unknown; merchantAccountId?: unknown;
};

function signatureMatches(rawBody: string, header: string, secret: string) {
  if (!/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const actual = Buffer.from(header.slice(7), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(request: Request) {
  const secret = (process.env.PAYMENT_WEBHOOK_SECRET || "").trim();
  const configuredProvider = (process.env.PAYMENT_PROVIDER_CODE || "").trim();
  if (!secret || !configuredProvider) {
    return NextResponse.json({ error: "Webhook configuration absent" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 64 * 1024) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const signature = request.headers.get("X-Payment-Signature") || "";
  if (!signatureMatches(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: PaymentEvent;
  try { event = JSON.parse(rawBody) as PaymentEvent; }
  catch { return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 }); }

  const eventId = typeof event.eventId === "string" ? event.eventId.trim() : "";
  const eventType = typeof event.eventType === "string" ? event.eventType.trim() : "";
  const orderRef = typeof event.orderRef === "string" ? event.orderRef.trim() : "";
  const transactionId = typeof event.transactionId === "string" ? event.transactionId.trim() : "";
  const providerCode = typeof event.providerCode === "string" ? event.providerCode.trim() : "";
  const merchantAccountId = typeof event.merchantAccountId === "string" ? event.merchantAccountId.trim() : "";
  const amountMinor = event.amountMinor;
  const currency = typeof event.currency === "string" ? event.currency : "";
  if (!eventId || eventId.length > 128 || !["payment.succeeded", "payment.failed", "payment.pending"].includes(eventType) ||
      !orderRef || orderRef.length > 100 || !Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0 ||
      currency !== "INR" || !transactionId || transactionId.length > 160 ||
      !providerCode || providerCode.length > 64 || !merchantAccountId || merchantAccountId.length > 160) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }
  if (providerCode !== configuredProvider) {
    return NextResponse.json({ error: "Provider mismatch" }, { status: 403 });
  }

  try {
    const db = getTurso();
    const duplicate = await db.execute({
      sql: "SELECT event_id FROM webhook_events WHERE event_id = ? LIMIT 1",
      args: [eventId]
    });
    if (duplicate.rows.length) {
      return NextResponse.json({ accepted: true, duplicate: true, paid: false }, { status: 200 });
    }

    const found = await db.execute({
      sql: `SELECT o.id, o.merchant_uid, o.amount_minor, o.currency, o.provider_code,
                   o.provider_account_id, o.status, p.payment_status
            FROM payment_orders o
            LEFT JOIN payment_links p ON p.id = o.id
            WHERE o.provider_order_id = ? LIMIT 1`,
      args: [orderRef]
    });
    const order = found.rows[0];
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (String(order.provider_code) !== providerCode || !order.provider_account_id ||
        String(order.provider_account_id) !== merchantAccountId) {
      return NextResponse.json({ error: "Merchant account mismatch" }, { status: 403 });
    }
    if (currency !== String(order.currency) || Number(amountMinor) !== Number(order.amount_minor)) {
      return NextResponse.json({ error: "Amount or currency mismatch" }, { status: 409 });
    }

    const now = new Date().toISOString();
    const tx = await db.transaction("write");
    try {
      const inserted = await tx.execute({
        sql: `INSERT OR IGNORE INTO webhook_events
          (id,event_id,event_type,order_ref,order_id,merchant_uid,amount_minor,currency,transaction_id,
           provider_code,merchant_account_id,review_status,raw_payload,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,'needs_review',?,?)`,
        args: [randomUUID(), eventId, eventType, orderRef, String(order.id), String(order.merchant_uid),
          Number(amountMinor), currency, transactionId, providerCode, merchantAccountId, rawBody, now]
      });
      if (!Number(inserted.rowsAffected)) {
        await tx.commit();
        return NextResponse.json({ accepted: true, duplicate: true, paid: false }, { status: 200 });
      }

      if (eventType === "payment.succeeded") {
        await tx.execute({
          sql: `UPDATE payment_orders SET status='needs_review', reconciliation_status='needs_review',
                webhook_transaction_id=?, updated_at=?
                WHERE id=? AND status NOT IN ('paid','refunded') AND reconciliation_status NOT IN ('operator_approved','operator_rejected')`,
          args: [transactionId, now, String(order.id)]
        });
        await tx.execute({
          sql: `UPDATE payment_links SET payment_status='needs_review', last_reconciled_at=?, updated_at=?
                WHERE id=? AND payment_status NOT IN ('paid','refunded')`,
          args: [now, now, String(order.id)]
        });
      }
      await tx.execute({
        sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json,created_at) VALUES (?,?,?,?,?,?)",
        args: [randomUUID(), String(order.merchant_uid), "payment.webhook_received", "provider-webhook",
          JSON.stringify({ eventId, eventType, orderRef, transactionId, providerCode, amountMinor: Number(amountMinor), paid: false }), now]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }

    return NextResponse.json({
      accepted: true, paid: false, status: eventType === "payment.succeeded" ? "needs_review" : eventType,
      eventId, orderRef
    }, { status: 202 });
  } catch (error) {
    console.error("Payment webhook intake failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not record webhook event" }, { status: 500 });
  }
}
