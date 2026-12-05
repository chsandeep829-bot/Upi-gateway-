import { NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, token_prefix, device_label, created_at, last_seen_at, last_notification_at FROM macrodroid_connections WHERE merchant_uid = ? AND revoked_at IS NULL LIMIT 1",
      args: [identity.uid]
    });
    return NextResponse.json({ connection: result.rows[0] ?? null });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load MacroDroid connection." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const body = await request.json().catch(() => ({})) as { deviceLabel?: unknown };
    const deviceLabel = typeof body.deviceLabel === "string" ? body.deviceLabel.trim().slice(0, 80) : "MacroDroid Android device";
    const token = "md_" + randomBytes(32).toString("base64url");
    const id = randomUUID();
    const db = getTurso();
    await db.batch([
      { sql: "UPDATE macrodroid_connections SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ? AND revoked_at IS NULL", args: [identity.uid] },
      { sql: "INSERT INTO macrodroid_connections (id, merchant_uid, token_hash, token_prefix, device_label) VALUES (?, ?, ?, ?, ?)", args: [id, identity.uid, hashToken(token), token.slice(0, 9), deviceLabel || "MacroDroid Android device"] }
    ], "write");
    await recordAuditEvent(identity.uid, identity.uid, "macrodroid.secret_created", { connectionId: id });
    return NextResponse.json({
      connection: { id, token_prefix: token.slice(0, 9), device_label: deviceLabel || "MacroDroid Android device", created_at: new Date().toISOString(), last_seen_at: null, last_notification_at: null },
      secret: token,
      webhookUrl: new URL("/api/macrodroid/notification", request.url).toString(),
      warning: "Copy this secret now. It is stored as a hash and cannot be shown again. Creating a new secret revokes the previous one."
    }, { status: 201 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    console.error("MacroDroid secret creation failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not create the MacroDroid secret. Apply the latest database migrations and try again." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "UPDATE macrodroid_connections SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ? AND revoked_at IS NULL",
      args: [identity.uid]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "macrodroid.secret_revoked");
    return NextResponse.json({ ok: true, revoked: Number(result.rowsAffected) > 0 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not revoke the MacroDroid secret." }, { status: unauthorized ? 401 : 500 });
  }
}
