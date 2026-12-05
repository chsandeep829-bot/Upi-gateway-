import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { encryptSecret } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  const status = message === "UNAUTHORIZED" ? 401 : 400;
  return NextResponse.json({ error: status === 401 ? "Please sign in again." : message }, { status });
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const result = await getTurso().execute({
      sql: "SELECT provider_code, display_name, status, updated_at, CASE WHEN credentials_ciphertext IS NULL THEN 0 ELSE 1 END AS configured FROM provider_connections WHERE merchant_uid = ? ORDER BY display_name",
      args: [identity.uid]
    });
    return NextResponse.json({ providers: result.rows });
  } catch (error) { return fail(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json() as { providerCode?: unknown; displayName?: unknown; credentials?: unknown };
    const providerCode = typeof body.providerCode === "string" ? body.providerCode.trim().toLowerCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
    if (!/^[a-z0-9_-]{2,40}$/.test(providerCode)) throw new Error("Provider code must be 2–40 lowercase letters, numbers, underscores or hyphens.");
    if (displayName.length < 2) throw new Error("Provider name must contain at least 2 characters.");
    if (!body.credentials || typeof body.credentials !== "object" || Array.isArray(body.credentials)) throw new Error("Credentials must be a JSON object.");
    const serialized = JSON.stringify(body.credentials);
    if (serialized.length > 10000 || serialized === "{}") throw new Error("Credentials must be non-empty and no larger than 10 KB.");
    const ciphertext = encryptSecret(serialized);
    await getTurso().execute({
      sql: `INSERT INTO provider_connections (id, merchant_uid, provider_code, display_name, status, credentials_ciphertext, credentials_key_version)
            VALUES (?, ?, ?, ?, 'pending', ?, 1)
            ON CONFLICT(merchant_uid, provider_code) DO UPDATE SET
              display_name = excluded.display_name,
              status = 'pending',
              credentials_ciphertext = excluded.credentials_ciphertext,
              credentials_key_version = 1,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [randomUUID(), identity.uid, providerCode, displayName, ciphertext]
    });
    await recordAuditEvent(identity.uid, identity.uid, "provider.credentials_saved", { providerCode });
    return NextResponse.json({ ok: true, status: "pending", message: "Credentials encrypted and saved. Provider authorization and sandbox verification are still required." });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { providerCode?: unknown };
    const providerCode = typeof body.providerCode === "string" ? body.providerCode.trim().toLowerCase() : "";
    if (!/^[a-z0-9_-]{2,40}$/.test(providerCode)) throw new Error("A valid provider code is required.");
    const result = await getTurso().execute({
      sql: "DELETE FROM provider_connections WHERE merchant_uid = ? AND provider_code = ?",
      args: [identity.uid, providerCode]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "provider.removed", { providerCode });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) { return fail(error); }
}
