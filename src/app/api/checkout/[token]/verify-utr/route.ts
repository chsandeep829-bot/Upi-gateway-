import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function addPeriod(from: Date, cycle: string): string {
  const end = new Date(from);
  if (cycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  return end.toISOString();
}

function parseCapturedPhonePeEvent(message: string) {
  const utr = message.match(/\b(?:UTR|RRN)\b(?:\s*\[[^\]]{0,160}\])?\s*[:#-]?\s*([A-Z0-9]{8,30})\b/i)?.[1]?.toUpperCase() || "";
  const amountText = message.match(/(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i)?.[1] || "";
  const amount = amountText ? Number(amountText.replace(/,/g, "")) : NaN;
  const amountMinor = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
  const phonepeTransactionId = message.match(/\bPhonePe\s+Transaction\s+ID\b(?:\s*\[[^\]]{0,160}\])?\s*[:#-]?\s*([A-Z0-9]{8,40})\b/i)?.[1]?.toUpperCase() || "";
  const successful = /\b(?:transaction|payment)\s+(?:is\s+)?successful\b|\bpaid successfully\b/i.test(message);
  return { utr, amountMinor, phonepeTransactionId, successful };
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
      return NextResponse.json({ verified: false, message: "Invalid checkout reference." }, { status: 400 });
    }

    const body = await request.json().catch(() => null) as { utr?: unknown } | null;
    const utr = typeof body?.utr === "string" ? body.utr.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{8,30}$/.test(utr)) {
      return NextResponse.json({ verified: false, message: "Enter a valid UTR / RRN (8–30 letters or numbers)." }, { status: 400 });
    }

    const db = getTurso();
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const lookup = await db.execute({
      sql: `SELECT id, merchant_uid, order_ref, amount_minor, description, status, payment_status,
                   created_at, expires_at
            FROM payment_links WHERE token_hash = ? LIMIT 1`,
      args: [tokenHash]
    });
    const order = lookup.rows[0];
    if (!order) return NextResponse.json({ verified: false, message: "Checkout not found." }, { status: 404 });

    if (String(order.payment_status) === "paid") {
      return NextResponse.json({ verified: true, status: "paid", message: "This order is already marked as paid." });
    }
    if (String(order.status) !== "active" || Date.parse(String(order.expires_at)) <= Date.now()) {
      return NextResponse.json({ verified: false, message: "This payment link has expired or is no longer active." }, { status: 409 });
    }
    if (!["pending", "pending_verification"].includes(String(order.payment_status || "pending"))) {
      return NextResponse.json({ verified: false, message: "This order is not awaiting payment." }, { status: 409 });
    }

    // Only compare against PhonePe events captured by the merchant's authenticated
    // MacroDroid connection after this order was created and before it expires.
    const events = await db.execute({
      sql: `SELECT message, created_at FROM macrodroid_forwarded_events
            WHERE merchant_uid = ? AND source = 'phonepe'
              AND created_at >= ? AND created_at <= ?
            ORDER BY created_at DESC LIMIT 500`,
      args: [String(order.merchant_uid), String(order.created_at), String(order.expires_at)]
    });
    const matchingEvents = events.rows
      .map(row => ({ ...parseCapturedPhonePeEvent(String(row.message || "")), capturedAt: String(row.created_at || "") }))
      .filter(event => event.utr === utr && event.successful);
    if (!matchingEvents.length) {
      return NextResponse.json({
        verified: false,
        message: "Payment not found yet. Check the UTR in your PhonePe transaction details and try again after the merchant's device captures the successful payment."
      });
    }
    const exactAmountEvent = matchingEvents.find(event => event.amountMinor === Number(order.amount_minor));
    if (!exactAmountEvent) {
      return NextResponse.json({
        verified: false,
        message: "This UTR was captured, but its payment amount does not match this order. The order remains pending."
      });
    }

    // If more than one same-amount order was awaiting payment when this UTR
    // arrived, the customer claim alone cannot safely identify which order it belongs to.
    const competingOrders = await db.execute({
      sql: `SELECT id FROM payment_links
            WHERE merchant_uid = ? AND status = 'active'
              AND payment_status IN ('pending','pending_verification')
              AND amount_minor = ? AND created_at <= ? AND expires_at >= ?`,
      args: [String(order.merchant_uid), Number(order.amount_minor), exactAmountEvent.capturedAt, exactAmountEvent.capturedAt]
    });
    if (competingOrders.rows.length !== 1 || String(competingOrders.rows[0]?.id) !== String(order.id)) {
      return NextResponse.json({
        verified: false,
        message: "This payment matches the amount, but another same-amount order was also pending at that time. To prevent assigning the payment to the wrong customer, the order remains pending and needs merchant review."
      }, { status: 409 });
    }

    const transactionRef = exactAmountEvent.phonepeTransactionId || utr;
    const nowIso = new Date().toISOString();
    const tx = await db.transaction("write");
    let premiumActivated = false;
    try {
      const currentResult = await tx.execute({
        sql: "SELECT id, merchant_uid, amount_minor, description, status, payment_status FROM payment_links WHERE id = ? AND merchant_uid = ? LIMIT 1",
        args: [String(order.id), String(order.merchant_uid)]
      });
      const current = currentResult.rows[0];
      if (!current || String(current.status) !== "active" ||
          !["pending", "pending_verification"].includes(String(current.payment_status || "pending")) ||
          Number(current.amount_minor) !== Number(order.amount_minor)) {
        await tx.rollback();
        if (String(current?.payment_status) === "paid") {
          return NextResponse.json({ verified: true, status: "paid", message: "This order is already marked as paid." });
        }
        return NextResponse.json({ verified: false, message: "The order changed while verification was running. Refresh the checkout and try again." }, { status: 409 });
      }

      const duplicate = await tx.execute({
        sql: "SELECT id FROM payment_links WHERE id <> ? AND (utr = ? OR provider_transaction_id = ?) LIMIT 1",
        args: [String(order.id), utr, transactionRef]
      });
      if (duplicate.rows.length) {
        await tx.rollback();
        return NextResponse.json({ verified: false, message: "This UTR has already been used for another order. Contact the merchant if you believe this is an error." }, { status: 409 });
      }

      await tx.execute({
        sql: "UPDATE payment_links SET payment_status='paid',provider_transaction_id=COALESCE(provider_transaction_id,?),utr=COALESCE(utr,?),paid_at=?,last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND status='active' AND payment_status IN ('pending','pending_verification')",
        args: [transactionRef, utr, nowIso, nowIso, nowIso, String(order.id), String(order.merchant_uid)]
      });
      const refreshed = await tx.execute({
        sql: "SELECT payment_status,description FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
        args: [String(order.id), String(order.merchant_uid)]
      });
      const paidRow = refreshed.rows[0];
      if (String(paidRow?.payment_status) !== "paid") {
        await tx.rollback();
        return NextResponse.json({ verified: false, message: "The payment could not be attached to this order. Please contact the merchant." }, { status: 409 });
      }

      await tx.execute({
        sql: "UPDATE payment_orders SET status='paid',reconciliation_status='utr_verified',provider_transaction_id=COALESCE(?,provider_transaction_id),utr=COALESCE(?,utr),updated_at=? WHERE id=? AND merchant_uid=?",
        args: [transactionRef, utr, nowIso, String(order.id), String(order.merchant_uid)]
      });
      await tx.execute({
        sql: "INSERT INTO transactions (id,merchant_uid,order_id,provider_transaction_id,amount_minor,currency,status,provider_payload_json) VALUES (?,?,?,?,?,'INR','succeeded',?)",
        args: [randomUUID(), String(order.merchant_uid), String(order.id), transactionRef, Number(order.amount_minor),
          JSON.stringify({ source: "phonepe_macro_captured_utr_claim", orderRef: String(order.order_ref || ""), utr, phonepeTransactionId: exactAmountEvent.phonepeTransactionId || null, customerSubmittedUtr: true })]
      });

      const premium = String(paidRow.description || "").match(/^PREMIUM_SUBSCRIPTION\|plan=(starter|growth|business)\|cycle=(monthly|yearly)\|uid=(.+)$/);
      if (premium && premium[3] === String(order.merchant_uid)) {
        const planCode = premium[1];
        const cycle = premium[2];
        await tx.execute({
          sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid,plan_code,billing_cycle,status) VALUES (?,'free','monthly','active')",
          args: [String(order.merchant_uid)]
        });
        await tx.execute({
          sql: "UPDATE merchant_subscriptions SET plan_code=?,billing_cycle=?,status='active',pending_plan_code=NULL,pending_billing_cycle=NULL,current_period_end=?,updated_at=? WHERE merchant_uid=?",
          args: [planCode, cycle, addPeriod(new Date(), cycle), nowIso, String(order.merchant_uid)]
        });
        premiumActivated = true;
      }

      await tx.execute({
        sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json,created_at) VALUES (?,?,?,?,?,?)",
        args: [randomUUID(), String(order.merchant_uid), "payment.customer_utr_verified", String(order.merchant_uid),
          JSON.stringify({ orderRef: String(order.order_ref || ""), amountMinor: Number(order.amount_minor), utr, source: "phonepe_macro_captured_event", premiumActivated }), nowIso]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }

    return NextResponse.json({
      verified: true,
      status: "paid",
      premiumActivated,
      message: "UTR matched a successful PhonePe transaction captured by the merchant's connected device, and the exact order amount matched."
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Checkout UTR verification failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ verified: false, message: "Could not verify this UTR right now. Please try again." }, { status: 500 });
  }
}
