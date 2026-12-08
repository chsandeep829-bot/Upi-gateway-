import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { fetchRazorpayPayment, verifyWebhookSignature } from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid Razorpay webhook signature." }, { status: 400 });
  }
  try {
    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string } } };
    };
    if (event.event !== "payment.captured") {
      return NextResponse.json({ received: true, ignored: true });
    }
    const paymentId = String(event.payload?.payment?.entity?.id || "");
    const orderId = String(event.payload?.payment?.entity?.order_id || "");
    if (!paymentId || !orderId) {
      return NextResponse.json({ error: "Webhook payment details are incomplete." }, { status: 400 });
    }

    const db = getTurso();
    const lookup = await db.execute({
      sql: `SELECT a.id AS attempt_id,a.payment_link_id,a.merchant_uid,a.amount_minor,a.currency
            FROM payment_provider_attempts a
            WHERE a.provider_code='razorpay_live' AND a.provider_order_id=? LIMIT 1`,
      args: [orderId]
    });
    const attempt = lookup.rows[0];
    if (!attempt) return NextResponse.json({ received: true, unmatched: true });

    const payment = await fetchRazorpayPayment(paymentId);
    if (payment.order_id !== orderId || payment.status !== "captured" || payment.captured !== true ||
        Number(payment.amount) !== Number(attempt.amount_minor) ||
        String(payment.currency).toUpperCase() !== String(attempt.currency).toUpperCase()) {
      return NextResponse.json({ error: "Captured payment does not match the stored order." }, { status: 409 });
    }

    const now = new Date().toISOString();
    const tx = await db.transaction("write");
    try {
      const duplicate = await tx.execute({
        sql: "SELECT id FROM transactions WHERE provider_transaction_id=? LIMIT 1",
        args: [paymentId]
      });
      if (duplicate.rows.length) {
        await tx.rollback();
        return NextResponse.json({ received: true, duplicate: true });
      }
      const linkUpdate = await tx.execute({
        sql: "UPDATE payment_links SET payment_status='paid',provider_transaction_id=?,paid_at=?,last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND status='active' AND payment_status='pending'",
        args: [paymentId, now, now, now, String(attempt.payment_link_id), String(attempt.merchant_uid)]
      });
      if (Number(linkUpdate.rowsAffected) !== 1) {
        await tx.rollback();
        return NextResponse.json({ error: "The checkout link is no longer awaiting payment through this method." }, { status: 409 });
      }
      await tx.execute({
        sql: "UPDATE payment_orders SET provider_code='razorpay_live',provider_order_id=?,provider_transaction_id=?,status='paid',updated_at=? WHERE id=? AND merchant_uid=?",
        args: [orderId, paymentId, now, String(attempt.payment_link_id), String(attempt.merchant_uid)]
      });
      await tx.execute({
        sql: "UPDATE payment_provider_attempts SET status='captured',provider_transaction_id=?,updated_at=? WHERE id=? AND provider_order_id=?",
        args: [paymentId, now, String(attempt.attempt_id), orderId]
      });
      await tx.execute({
        sql: "INSERT INTO transactions (id,merchant_uid,order_id,provider_transaction_id,amount_minor,currency,status,provider_payload_json) VALUES (?,?,?,?,?,?,'succeeded',?)",
        args: [randomUUID(), String(attempt.merchant_uid), String(attempt.payment_link_id), paymentId, Number(attempt.amount_minor), String(attempt.currency), JSON.stringify({ provider: "razorpay_live", orderId, paymentId, source: "webhook" })]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
    return NextResponse.json({ received: true, status: "paid" });
  } catch (error) {
    console.error("Razorpay webhook processing failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not process Razorpay webhook." }, { status: 500 });
  }
}
