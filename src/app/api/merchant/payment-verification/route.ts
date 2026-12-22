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
    const result = await getTurso().execute({
      sql: `SELECT id,event_id,event_type,order_ref,amount_minor,currency,transaction_id,provider_code,
                   merchant_account_id,review_status,created_at,operator_reviewed_at,operator_reviewed_by
            FROM webhook_events WHERE merchant_uid=? ORDER BY created_at DESC LIMIT ?`,
      args: [identity.uid, limit]
    });
    return NextResponse.json({ webhookEvents: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load webhook events." }, { status: unauthorized ? 401 : 500 });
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
