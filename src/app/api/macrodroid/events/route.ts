import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { hashDeviceCredential } from "@/lib/device-auth";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseAmountMinor(value: unknown): number | null {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/,/g, "").trim()) : NaN;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return null;
  const minor = Math.round(amount * 100);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+([A-Za-z0-9_-]{40,100})$/i);
    if (!match) return NextResponse.json({ error: "Missing MacroDroid bearer token." }, { status: 401 });
    const tokenHash = hashDeviceCredential(match[1]);
    const db = getTurso();
    const connectionResult = await db.execute({
      sql: "SELECT id, merchant_uid FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [tokenHash]
    });
    const connection = connectionResult.rows[0];
    if (!connection) return NextResponse.json({ error: "MacroDroid connection is invalid or revoked." }, { status: 401 });

    const body = await request.json() as Record<string, unknown>;
    const eventUid = typeof body.eventId === "string" ? body.eventId.trim() : "";
    const transactionRef = typeof body.transactionRef === "string" ? body.transactionRef.trim().replace(/\s+/g, "").toUpperCase() : "";
    const amountMinor = parseAmountMinor(body.amount);
    const occurredAt = typeof body.occurredAt === "string" ? body.occurredAt : "";
    const occurredMs = Date.parse(occurredAt);
    const sourceLabel = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "Bank SMS";
    const payerName = typeof body.payerName === "string" ? body.payerName.trim().slice(0, 100) : "";
    const bankName = typeof body.bankName === "string" ? body.bankName.trim().slice(0, 100) : "";
    const accountLast4 = typeof body.accountLast4 === "string" && /^\d{4}$/.test(body.accountLast4) ? body.accountLast4 : "";

    if (!/^[A-Za-z0-9-]{6,40}$/.test(eventUid) ||
        !/^[A-Z0-9]{6,35}$/.test(transactionRef) ||
        !amountMinor || !Number.isFinite(occurredMs) ||
        occurredMs > Date.now() + 300000 || occurredMs < Date.now() - 90 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: "Invalid event. Required: eventId, transactionRef, amount and a valid occurredAt timestamp." }, { status: 400 });
    }

    const recent = await db.execute({
      sql: "SELECT COUNT(*) AS total FROM macrodroid_events WHERE merchant_uid = ? AND received_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')",
      args: [String(connection.merchant_uid)]
    });
    if (Number(recent.rows[0]?.total ?? 0) >= 60) return NextResponse.json({ error: "Rate limit reached. Try again shortly." }, { status: 429 });

    const id = randomUUID();
    try {
      await db.execute({
        sql: "INSERT INTO macrodroid_events (id, merchant_uid, connection_id, event_uid, transaction_ref, amount_minor, source_label, payer_name, bank_name, account_last4, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [id, String(connection.merchant_uid), String(connection.id), eventUid, transactionRef, amountMinor, sourceLabel || "Bank SMS", payerName, bankName, accountLast4, new Date(occurredMs).toISOString()]
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/UNIQUE constraint failed/i.test(message)) {
        return NextResponse.json({ accepted: true, duplicate: true, matchStatus: "DUPLICATE" });
      }
      throw error;
    }
    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
      args: [String(connection.id)]
    });
    return NextResponse.json({
      accepted: true,
      duplicate: false,
      eventId: id,
      transactionRef,
      amountMinor,
      matchStatus: "UNMATCHED",
      settlementVerified: false,
      message: "Transaction observation received. It is not bank-verified."
    });
  } catch {
    return NextResponse.json({ error: "Could not accept MacroDroid event." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, event_uid, transaction_ref, amount_minor, source_label, payer_name, bank_name, account_last4, occurred_at, received_at, match_status FROM macrodroid_events WHERE merchant_uid = ? ORDER BY received_at DESC LIMIT 100",
      args: [identity.uid]
    });
    return NextResponse.json({
      events: result.rows.map(row => ({
        id: String(row.id),
        eventId: String(row.event_uid),
        transactionRef: String(row.transaction_ref),
        amountMinor: Number(row.amount_minor),
        source: String(row.source_label),
        payerName: String(row.payer_name),
        bankName: String(row.bank_name),
        accountLast4: String(row.account_last4),
        occurredAt: String(row.occurred_at),
        receivedAt: String(row.received_at),
        matchStatus: String(row.match_status)
      }))
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
}
