import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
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

function validateWebhookUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 500) throw new Error("Enter a valid HTTPS webhook URL.");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Enter a valid HTTPS webhook URL."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Webhook URL must use HTTPS and cannot contain embedded credentials.");
  if (["localhost", "127.0.0.1", "::1"].includes(url.hostname.toLowerCase())) throw new Error("Local webhook addresses are not allowed.");
  return url.toString();
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, url, enabled, created_at, updated_at FROM webhook_endpoints WHERE merchant_uid = ? ORDER BY created_at DESC",
      args: [identity.uid]
    });
    return NextResponse.json({ webhooks: result.rows });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const body = await request.json() as { url?: unknown };
    const url = validateWebhookUrl(body.url);
    const id = randomUUID();
    const secret = `UPI_GATEWAY_WEBHOOK_${randomBytes(32).toString("base64url")}`;
    await getTurso().execute({
      sql: "INSERT INTO webhook_endpoints (id, merchant_uid, url, secret_ciphertext, enabled) VALUES (?, ?, ?, ?, 1)",
      args: [id, identity.uid, url, encryptSecret(secret)]
    });
    await recordAuditEvent(identity.uid, identity.uid, "webhook.created", { webhookId: id });
    return NextResponse.json({ id, url, secret, warning: "Copy this signing secret now. It cannot be displayed again. Event delivery is not yet implemented, so this endpoint will not receive payment events." }, { status: 201 });
  } catch (error) {
    console.error("Webhook endpoint creation failed:", error);
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { id?: unknown; enabled?: unknown; rotateSecret?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new Error("Webhook ID is required.");
    if (body.rotateSecret === true) {
      const secret = `UPI_GATEWAY_WEBHOOK_${randomBytes(32).toString("base64url")}`;
      const result = await getTurso().execute({
        sql: "UPDATE webhook_endpoints SET secret_ciphertext = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ?",
        args: [encryptSecret(secret), id, identity.uid]
      });
      if (result.rowsAffected) {
        await recordAuditEvent(identity.uid, identity.uid, "webhook.secret_rotated", { webhookId: id });
        return NextResponse.json({ ok: true, secret, warning: "The new signing secret is shown once. Update your endpoint configuration now." });
      }
      return NextResponse.json({ error: "Webhook endpoint not found." }, { status: 404 });
    }
    if (typeof body.enabled !== "boolean") throw new Error("Provide an enabled state or request secret rotation.");
    const result = await getTurso().execute({
      sql: "UPDATE webhook_endpoints SET enabled = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ?",
      args: [body.enabled ? 1 : 0, id, identity.uid]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "webhook.updated", { webhookId: id, enabled: body.enabled });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { id?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new Error("Webhook ID is required.");
    const result = await getTurso().execute({
      sql: "DELETE FROM webhook_endpoints WHERE id = ? AND merchant_uid = ?",
      args: [id, identity.uid]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "webhook.deleted", { webhookId: id });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) { return fail(error); }
}
