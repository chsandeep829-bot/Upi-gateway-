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
    const body = await request.json().catch(() => ({})) as { label?: unknown };
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : "";
    if (label.length < 2) return NextResponse.json({ error: "Key label must contain at least 2 characters." }, { status: 400 });
    const key = createApiKey();
    const id = randomUUID();
    await getTurso().execute({
      sql: "INSERT INTO api_keys (id, merchant_uid, label, key_prefix, key_hash) VALUES (?, ?, ?, ?, ?)",
      args: [id, identity.uid, label, key.prefix, key.hash]
    });
    await recordAuditEvent(identity.uid, identity.uid, "api_key.created", { keyId: id, label });
    return NextResponse.json({ id, label, prefix: key.prefix, secret: key.raw, warning: "Copy this key now. It cannot be displayed again. This is a test-mode API key; it cannot collect or verify live payments." }, { status: 201 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    console.error("API key creation failed:", error);
    const message = error instanceof Error ? error.message : "Unknown server error.";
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
