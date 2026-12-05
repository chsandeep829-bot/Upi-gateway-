import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { createApiKey } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, label, key_prefix, last_used_at, expires_at, created_at FROM api_keys WHERE merchant_uid = ? AND revoked_at IS NULL ORDER BY created_at DESC",
      args: [identity.uid]
    });
    return NextResponse.json({ keys: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load API keys." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const body = await request.json().catch(() => ({})) as { label?: unknown; expiresInDays?: unknown; mode?: unknown };
    const mode = body.mode === "live" ? "live" : "test";
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : "";
    if (label.length < 2) return NextResponse.json({ error: "Key label must contain at least 2 characters." }, { status: 400 });
    const expiresInDays = body.expiresInDays === undefined ? 90 : body.expiresInDays;
    if (typeof expiresInDays !== "number" || !Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365) return NextResponse.json({ error: "Expiry must be between 1 and 365 days." }, { status: 400 });
    const expiresAt = new Date(Date.now() + expiresInDays * 86400000).toISOString();
    const key = createApiKey(mode);
    const id = randomUUID();
    await getTurso().execute({
      sql: "INSERT INTO api_keys (id, merchant_uid, label, key_prefix, key_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, identity.uid, label, key.prefix, key.hash, expiresAt]
    });
    await recordAuditEvent(identity.uid, identity.uid, "api_key.created", { keyId: id, label, expiresAt });
    return NextResponse.json({ id, label, mode, prefix: key.prefix, secret: key.raw, expiresAt, warning: mode === "live" ? "Copy this key now. It cannot be displayed again. It creates real UPI checkout links; payment status is pending until notification reconciliation and is not bank-verified." : "Copy this key now. It cannot be displayed again. This key is restricted to test orders." }, { status: 201 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    console.error("API key creation failed:", error);
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not create the test API key. Check server configuration and logs." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { id?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "API key ID is required." }, { status: 400 });
    const result = await getTurso().execute({
      sql: "UPDATE api_keys SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ? AND revoked_at IS NULL",
      args: [id, identity.uid]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "api_key.revoked", { keyId: id });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not revoke API key." }, { status: unauthorized ? 401 : 500 });
  }
}
