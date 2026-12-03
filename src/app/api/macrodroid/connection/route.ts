import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { hashDeviceCredential } from "@/lib/device-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, created_at, last_seen_at FROM macrodroid_connections WHERE merchant_uid = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    return NextResponse.json({
      connected: Boolean(row),
      connectedAt: row ? String(row.created_at) : null,
      lastSeenAt: row?.last_seen_at ? String(row.last_seen_at) : null
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load MacroDroid connection." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as Record<string, unknown>;
    const db = getTurso();
    if (body.action === "connect") {
      const merchant = await db.execute({ sql: "SELECT uid FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
      if (!merchant.rows[0]) return NextResponse.json({ error: "Create your business profile first." }, { status: 409 });
      const token = randomBytes(32).toString("base64url");
      await db.execute({
        sql: "UPDATE macrodroid_connections SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ? AND revoked_at IS NULL",
        args: [identity.uid]
      });
      await db.execute({
        sql: "INSERT INTO macrodroid_connections (id, merchant_uid, token_hash) VALUES (?, ?, ?)",
        args: [randomUUID(), identity.uid, hashDeviceCredential(token)]
      });
      return NextResponse.json({ connected: true, token, shownOnce: true });
    }
    if (body.action === "revoke") {
      await db.execute({
        sql: "UPDATE macrodroid_connections SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ? AND revoked_at IS NULL",
        args: [identity.uid]
      });
      return NextResponse.json({ revoked: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not update MacroDroid connection." }, { status: unauthorized ? 401 : 500 });
  }
}
