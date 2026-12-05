import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { getTurso } from "@/lib/turso";
import { encryptSecret } from "@/lib/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validateEndpoint(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "";
  if (value.length > 2048) throw new Error("Webhook URL is too long.");
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error("Enter a valid webhook URL."); }
  if (url.protocol !== "https:") throw new Error("Webhook endpoints must use HTTPS.");
  if (url.username || url.password || url.hash) throw new Error("Webhook URL cannot contain credentials or a fragment.");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host === "127.0.0.1" || host === "::1" || /^10\./.test(host) ||
      /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
    throw new Error("Use a public HTTPS endpoint, not a local or private network address.");
  }
  return url.toString();
}

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  const unauthorized = message === "UNAUTHORIZED";
  return NextResponse.json({ error: unauthorized ? "Please sign in again." : message }, { status: unauthorized ? 401 : 400 });
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT endpoint_url, secret_ciphertext, enabled, updated_at FROM merchant_webhook_destinations WHERE merchant_uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    return NextResponse.json({
      webhookUrl: row?.endpoint_url ? String(row.endpoint_url) : "",
      secretConfigured: Boolean(row?.secret_ciphertext),
      enabled: Boolean(row?.enabled),
      updatedAt: row?.updated_at ? String(row.updated_at) : null
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { webhookUrl?: unknown; secret?: unknown; enabled?: unknown };
    const webhookUrl = validateEndpoint(body.webhookUrl);
    const secret = typeof body.secret === "string" ? body.secret.trim() : "";
    if (secret && (secret.length < 24 || secret.length > 512)) {
      throw new Error("Signing secret must contain 24–512 characters.");
    }
    if (webhookUrl && !secret) {
      const existing = await getTurso().execute({
        sql: "SELECT secret_ciphertext FROM merchant_webhook_destinations WHERE merchant_uid = ? LIMIT 1",
        args: [identity.uid]
      });
      if (!existing.rows[0]?.secret_ciphertext) throw new Error("Enter a signing secret before enabling your webhook.");
    }
    const encrypted = secret ? encryptSecret(secret) : null;
    const enabled = webhookUrl && body.enabled !== false ? 1 : 0;
    await getTurso().execute({
      sql: `INSERT INTO merchant_webhook_destinations (merchant_uid, endpoint_url, secret_ciphertext, enabled)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(merchant_uid) DO UPDATE SET
              endpoint_url = excluded.endpoint_url,
              secret_ciphertext = COALESCE(excluded.secret_ciphertext, merchant_webhook_destinations.secret_ciphertext),
              enabled = excluded.enabled,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [identity.uid, webhookUrl, encrypted, enabled]
    });
    return NextResponse.json({ ok: true, enabled: Boolean(enabled), secretConfigured: Boolean(secret || webhookUrl) },
      { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return errorResponse(error); }
}
