import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { encryptSecret } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

class WebhookInputError extends Error {}

function fail(error: unknown) {
  if (error instanceof Error && error.message === "UNAUTHORIZED") {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (error instanceof WebhookInputError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  console.error("Webhook endpoint request failed:", error);
  return NextResponse.json({ error: "Webhook endpoint request failed. Check server configuration and logs." }, { status: 500 });
}

function validateWebhookUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 500) throw new WebhookInputError("Enter a valid HTTPS webhook URL.");
  let url: URL;
  try { url = new URL(value); } catch { throw new WebhookInputError("Enter a valid HTTPS webhook URL."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new WebhookInputError("Webhook URL must use HTTPS and cannot contain embedded credentials.");
  const hostname = url.hostname.toLowerCase().replace("[", "").replace("]", "");
  const hostParts = hostname.split(".");
  const isIpLiteral = hostname.includes(":") || (hostParts.length === 4 && hostParts.every(part => part.length > 0 && [...part].every(char => char >= "0" && char <= "9")));
  if (
    isIpLiteral ||
    !hostname.includes(".") ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".invalid") ||
    hostname.endsWith(".example")
  ) throw new WebhookInputError("Use a public DNS hostname; IP literals and local or reserved hosts are not allowed.");
  if (url.port && url.port !== "443") throw new WebhookInputError("Webhook URLs must use the standard HTTPS port.");
  if (url.hash) throw new WebhookInputError("Webhook URLs cannot contain fragments.");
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
      sql: "INSERT INTO webhook_endpoints (id, merchant_uid, url, secret_ciphertext, enabled) VALUES (?, ?, ?, ?, 0)",
      args: [id, identity.uid, url, encryptSecret(secret)]
    });
    await recordAuditEvent(identity.uid, identity.uid, "webhook.created", { webhookId: id });
    return NextResponse.json({ id, url, secret, warning: "Copy this signing secret now. It cannot be displayed again. This endpoint receives notification.received metadata only; it never receives payment-confirmed events." }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { id?: unknown; enabled?: unknown; rotateSecret?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new WebhookInputError("Webhook ID is required.");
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
    if (typeof body.enabled !== "boolean") throw new WebhookInputError("Provide an enabled state or request secret rotation.");
    if (body.enabled === true && (process.env.WEBHOOK_DISPATCH_SECRET || "").length < 32) return NextResponse.json({ error: "Webhook delivery is not configured yet. Set WEBHOOK_DISPATCH_SECRET and deploy the scheduled dispatcher first." }, { status: 503 });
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
    if (!id) throw new WebhookInputError("Webhook ID is required.");
    const result = await getTurso().execute({
      sql: "DELETE FROM webhook_endpoints WHERE id = ? AND merchant_uid = ?",
      args: [id, identity.uid]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "webhook.deleted", { webhookId: id });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) { return fail(error); }
}
