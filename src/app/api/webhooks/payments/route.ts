import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PaymentEvent = { eventId?: unknown; eventType?: unknown; orderRef?: unknown; amountMinor?: unknown; currency?: unknown; transactionId?: unknown; providerCode?: unknown; merchantAccountId?: unknown };

function validSignature(rawBody: string, supplied: string, secret: string) {
  const normalized = supplied.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const actual = Buffer.from(normalized, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Generic signed intake only. No installed PSP adapter can independently verify settlement, so this route never marks PAID. */
export async function POST(request: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  const configuredProvider = (process.env.PAYMENT_PROVIDER_CODE || "").trim().toLowerCase();
  if (!secret || !configuredProvider) return NextResponse.json({ error: "No verified payment-provider adapter is configured." }, { status: 503 });
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 64 * 1024) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  if (!validSignature(rawBody, request.headers.get("x-payment-signature") || "", secret)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  let event: PaymentEvent;
  try { event = JSON.parse(rawBody) as PaymentEvent; } catch { return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }); }

  const eventId = typeof event.eventId === "string" ? event.eventId.trim() : "";
  const eventType = typeof event.eventType === "string" ? event.eventType.trim().toLowerCase() : "";
  const orderRef = typeof event.orderRef === "string" ? event.orderRef.trim() : "";
  const transactionId = typeof event.transactionId === "string" ? event.transactionId.trim() : "";
  const providerCode = typeof event.providerCode === "string" ? event.providerCode.trim().toLowerCase() : "";
  const merchantAccountId = typeof event.merchantAccountId === "string" ? event.merchantAccountId.trim() : "";
  const amountMinor = event.amountMinor;
  const currency = typeof event.currency === "string" ? event.currency.toUpperCase() : "";
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(eventId) || !/^[A-Za-z0-9_-]{4,80}$/.test(orderRef) ||
      !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 1 || currency !== "INR" ||
      !["payment.succeeded","payment.failed","payment.pending"].includes(eventType) ||
      !/^[a-z0-9_-]{2,64}$/.test(providerCode) || !merchantAccountId || merchantAccountId.length > 128 ||
      (eventType === "payment.succeeded" && !transactionId)) {
    return NextResponse.json({ error: "Webhook fields are missing or invalid." }, { status: 400 });
  }
  if (providerCode !== configuredProvider) return NextResponse.json({ error: "Webhook provider mismatch." }, { status: 403 });

  try {
    const db = getTurso();
    const found = await db.execute({
      sql: `SELECT o.id,o.merchant_uid,o.amount_minor,o.currency,o.status,o.provider_code,o.provider_account_id,o.expires_at,p.expires_at AS link_expires_at
            FROM payment_orders o JOIN payment_links p ON p.id=o.id
            WHERE o.provider_order_id=? AND p.order_ref=? LIMIT 1`,
      args: [orderRef, orderRef]
    });
    const order = found.rows[0];
    if (!order) return NextResponse.json({ error: "Order reference not found." }, { status: 404 });
    if (String(order.provider_code).toLowerCase() !== providerCode || !order.provider_account_id || String(order.provider_account_id) !== merchantAccountId) {
      await recordAuditEvent(String(order.merchant_uid), "provider-webhook", "payment.webhook_mismatch", { orderRef, providerCode, merchantAccountId });
      return NextResponse.json({ error: "Provider or merchant account does not match the assigned order." }, { status: 403 });
    }
    if (Number(order.amount_minor) !== Number(amountMinor) || String(order.currency) !== currency) {
      await recordAuditEvent(String(order.merchant_uid), "provider-webhook", "payment.webhook_amount_mismatch", { orderRef, providerCode });
      return NextResponse.json({ error: "Webhook amount or currency mismatch." }, { status: 409 });
    }
    const tx = await db.transaction("write");
    try {
      const inserted = await tx.execute({
        sql: "INSERT OR IGNORE INTO payment_reconciliation_events (provider_code,provider_event_id,order_ref,event_type) VALUES (?,?,?,?)",
        args: [providerCode,eventId,orderRef,eventType]
      });
      if (!Number(inserted.rowsAffected)) { await tx.commit(); return NextResponse.json({ ok: true, duplicate: true }); }
      if (eventType === "payment.succeeded") {
        const expiry = Date.parse(String(order.expires_at || order.link_expires_at || ""));
        const late = !Number.isFinite(expiry) || expiry <= Date.now();
        const now = new Date().toISOString();
        await tx.execute({ sql: "UPDATE payment_links SET payment_status='needs_review',last_reconciled_at=?,updated_at=? WHERE id=? AND payment_status NOT IN ('paid','refunded')", args: [now,now,String(order.id)] });
        await tx.execute({ sql: "UPDATE payment_orders SET status='needs_review',updated_at=? WHERE id=? AND status NOT IN ('paid','refunded')", args: [now,String(order.id)] });
        await tx.commit();
        await recordAuditEvent(String(order.merchant_uid), "provider-webhook", late ? "payment.late_success_signal_review" : "payment.success_signal_review", { orderRef,providerCode,eventId,transactionId,requiresIndependentStatusCheck:true });
        return NextResponse.json({ ok:true,status:"needs_review",late,paid:false }, { status:202 });
      }
      await tx.commit();
      return NextResponse.json({ ok:true,recorded:true,paid:false }, { status:202 });
    } catch (error) { await tx.rollback().catch(() => undefined); throw error; }
  } catch (error) {
    console.error("Payment webhook review intake failed:", error);
    return NextResponse.json({ error: "Could not record payment event." }, { status: 500 });
  }
}
