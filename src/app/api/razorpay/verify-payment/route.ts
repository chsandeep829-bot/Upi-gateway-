import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { fetchRazorpayPayment, verifyCheckoutSignature } from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {
      token?: unknown; razorpay_payment_id?: unknown; razorpay_order_id?: unknown; razorpay_signature?: unknown;
    } | null;
    const token = typeof body?.token === "string" ? body.token : "";
    const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
    const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id : "";
    const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature : "";
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !paymentId || !orderId || !signature) {
      return NextResponse.json({ verified: false, error: "Missing or invalid checkout verification fields." }, { status: 400 });
    }
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) {
      return NextResponse.json({ verified: false, error: "Razorpay payment signature does not match." }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const db = getTurso();
    const lookup = await db.execute({
      sql: `SELECT p.id,p.merchant_uid,p.amount_minor,p.currency,p.payment_status,p.status,p.expires_at,
                   o.provider_order_id
            FROM payment_links p JOIN payment_orders o ON o.id=p.id AND o.merchant_uid=p.merchant_uid
            WHERE p.token_hash=? AND o.provider_code='razorpay_test' AND o.provider_order_id=? LIMIT 1`,
      args: [tokenHash, orderId]
    });
    const link = lookup.rows[0];
    if (!link) return NextResponse.json({ verified: false, error: "Razorpay order does not belong to this checkout link." }, { status: 404 });
    if (String(link.payment_status) === "paid") {
      return NextResponse.json({ verified: true, status: "paid", message: "This order is already paid." });
    }
    if (String(link.status) !== "active" || Date.parse(String(link.expires_at)) <= Date.now()) {
      return NextResponse.json({ verified: false, error: "The checkout link is expired or inactive." }, { status: 409 });
    }

    // A valid Checkout signature proves the callback, but we also fetch the
    // payment server-to-server and require a captured payment for this exact
    // order, amount and currency before marking the gateway order paid.
    const payment = await fetchRazorpayPayment(paymentId);
    if (payment.order_id !== orderId ||
        Number(payment.amount) !== Number(link.amount_minor) ||
        String(payment.currency).toUpperCase() !== String(link.currency).toUpperCase()) {
      return NextResponse.json({ verified: false, error: "Razorpay payment details do not match this order." }, { status: 400 });
    }
    if (payment.status !== "captured" || payment.captured !== true) {
      return NextResponse.json({ verified: false, status: payment.status, error: "Payment is not captured yet. The order remains unpaid." }, { status: 409 });
    }

    const now = new Date().toISOString();
    const tx = await db.transaction("write");
    try {
      const current = await tx.execute({
        sql: "SELECT payment_status FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
        args: [String(link.id), String(link.merchant_uid)]
      });
      if (String(current.rows[0]?.payment_status) === "paid") {
        await tx.rollback();
        return NextResponse.json({ verified: true, status: "paid", message: "This order is already paid." });
      }
      const duplicate = await tx.execute({
        sql: "SELECT order_id FROM transactions WHERE provider_transaction_id=? LIMIT 1",
        args: [paymentId]
      });
      if (duplicate.rows.length) {
        await tx.rollback();
        return NextResponse.json({ verified: false, error: "This Razorpay payment ID has already been applied to an order." }, { status: 409 });
      }
      await tx.execute({
        sql: "UPDATE payment_links SET payment_status='paid',provider_transaction_id=?,paid_at=?,last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND payment_status='pending'",
        args: [paymentId, now, now, now, String(link.id), String(link.merchant_uid)]
      });
      const refreshed = await tx.execute({
        sql: "SELECT payment_status FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
        args: [String(link.id), String(link.merchant_uid)]
      });
      if (String(refreshed.rows[0]?.payment_status) !== "paid") {
        await tx.rollback();
        return NextResponse.json({ verified: false, error: "The order could not be updated. Please contact the merchant." }, { status: 409 });
      }
      await tx.execute({
        sql: "UPDATE payment_orders SET status='paid',updated_at=? WHERE id=? AND merchant_uid=?",
        args: [now, String(link.id), String(link.merchant_uid)]
      });
      await tx.execute({
        sql: "INSERT INTO transactions (id,merchant_uid,order_id,provider_transaction_id,amount_minor,currency,status,provider_payload_json) VALUES (?,?,?,?,?,?,'succeeded',?)",
        args: [randomUUID(), String(link.merchant_uid), String(link.id), paymentId, Number(link.amount_minor), String(link.currency), JSON.stringify({ provider: "razorpay_test", orderId, paymentId, status: payment.status })]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
    return NextResponse.json({ verified: true, status: "paid", payment_id: paymentId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = Number((error as { status?: number })?.status || 0);
    console.error("Razorpay payment verification failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { verified: false, error: status === 401 ? "Razorpay API authentication failed." : "Could not verify the Razorpay payment." },
      { status: status === 401 ? 401 : 500 }
    );
  }
}
