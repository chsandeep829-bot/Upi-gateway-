import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const rawLimit = Number(new URL(request.url).searchParams.get("limit") || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 100;
    const db = getTurso();
    const [result, orderResult, webhookResult] = await Promise.all([
      db.execute({ sql: "SELECT id, source, app_name, sender, title, message, received_at, device_label, created_at FROM macrodroid_forwarded_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT ?", args: [identity.uid, limit] }),
      db.execute({ sql: "SELECT order_ref, amount_minor, payment_status FROM payment_links WHERE merchant_uid = ? AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 1000", args: [identity.uid] }),
      db.execute({ sql: `SELECT id,event_id,event_type,order_ref,amount_minor,currency,transaction_id,provider_code,
                         merchant_account_id,review_status,created_at,operator_reviewed_at,operator_reviewed_by
                  FROM webhook_events WHERE merchant_uid=? ORDER BY created_at DESC LIMIT ?`, args: [identity.uid, limit] })
    ]);
    const normalize = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const orders = orderResult.rows.map(row => ({
      orderRef: String(row.order_ref || ""), normalizedRef: normalize(String(row.order_ref || "")),
      amountMinor: Number(row.amount_minor), paymentStatus: String(row.payment_status || "pending")
    })).filter(order => order.normalizedRef);
    const events = result.rows.map(row => {
      const text = [String(row.title || ""), String(row.message || "")].join(" ");
      const orderTokens = text.match(/\bMBG[-_\s]*[A-Z0-9]{6,}\b/gi) || [];
      const matchedRef = orderTokens.map(normalize).find(token => orders.some(order => order.normalizedRef === token));
      const matchedOrder = matchedRef ? orders.find(order => order.normalizedRef === matchedRef) : undefined;
      const amountMatch = text.match(/[₹]\s*([\d,]+(?:\.\d{1,2})?)/);
      const amountMinor = amountMatch ? Math.round(Number(amountMatch[1].replace(/,/g, "")) * 100) : null;
      const amountMatches = !!matchedOrder && amountMinor !== null && amountMinor === matchedOrder.amountMinor;
      return { ...row, matchStatus: matchedOrder ? (amountMatches ? (matchedOrder.paymentStatus === "paid" ? "notification_auto_accepted" : "order_and_amount_match") : "order_match_amount_mismatch") : "no_order_match",
        matchedOrderRef: matchedOrder?.orderRef || null, matchedOrderStatus: matchedOrder?.paymentStatus || null, notificationAmountMinor: amountMinor };
    });
    return NextResponse.json({ events, webhookEvents: webhookResult.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load reconciliation events." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { eventId?: unknown; decision?: unknown; note?: unknown };
    const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
    const decision = body.decision === "approve" ? "operator_approved" : body.decision === "reject" ? "operator_rejected" : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
    if (!eventId || !decision) return NextResponse.json({ error: "A webhook event ID and approve/reject decision are required." }, { status: 400 });
    const db = getTurso();
    const found = await db.execute({ sql: "SELECT id,order_id,review_status FROM webhook_events WHERE event_id=? AND merchant_uid=? LIMIT 1", args: [eventId, identity.uid] });
    const event = found.rows[0];
    if (!event) return NextResponse.json({ error: "Webhook event not found." }, { status: 404 });
    if (String(event.review_status) !== "needs_review") return NextResponse.json({ error: "This event has already been reviewed." }, { status: 409 });
    const now = new Date().toISOString();
    const tx = await db.transaction("write");
    try {
      const updated = await tx.execute({
        sql: "UPDATE webhook_events SET review_status=?,operator_reviewed_at=?,operator_reviewed_by=?,operator_review_note=? WHERE id=? AND merchant_uid=? AND review_status='needs_review'",
        args: [decision, now, identity.uid, note, String(event.id), identity.uid]
      });
      if (!Number(updated.rowsAffected)) {
        await tx.rollback();
        return NextResponse.json({ error: "This event has already been reviewed." }, { status: 409 });
      }
      if (event.order_id) {
        await tx.execute({
          sql: "UPDATE payment_orders SET operator_review_status=?,operator_reviewed_at=?,operator_reviewed_by=?,reconciliation_status=? WHERE id=? AND merchant_uid=?",
          args: [decision, now, identity.uid, decision, String(event.order_id), identity.uid]
        });
      }
      await tx.execute({
        sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json,created_at) VALUES (?,?,?,?,?,?)",
        args: [randomUUID(), identity.uid, decision === "operator_approved" ? "payment.webhook_operator_approved" : "payment.webhook_operator_rejected",
          identity.uid, JSON.stringify({ eventId, note, explicitlyNotBankVerified: true }), now]
      });
      await tx.commit();
    } catch (error) { await tx.rollback().catch(() => undefined); throw error; }
    return NextResponse.json({ ok: true, status: decision, operatorReviewedAt: now, bankVerified: false });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not update operator review." }, { status: unauthorized ? 401 : 500 });
  }
}
