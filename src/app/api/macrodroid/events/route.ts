import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";

function safeText(value: unknown, max = 1200): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max)
    : "";
}
function looksLikeOtp(text: string): boolean {
  return /\b(otp|one[- ]time password|verification code|security code|login code|passcode)\b/i.test(text)
    || /\b\d{4,8}\b.*\b(valid for|expires|do not share|never share)\b/i.test(text);
}

/**
 * Archive-only Android UPI app event intake.
 * This route deliberately does not parse order references, reconcile payments,
 * create transactions, or update payment/subscription status.
 */
export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.match(/^Bearer\s+([^\s]+)\s*$/i)?.[1]?.trim() || "";
    if (!token || token.length < 40 || token.length > 200) {
      return NextResponse.json({ error: "Unauthorized device token." }, { status: 401 });
    }

    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const db = getTurso();
    const found = await db.execute({
      sql: "SELECT id, merchant_uid, device_label FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [tokenHash]
    });
    const connection = found.rows[0];
    if (!connection) {
      return NextResponse.json({ error: "Device token not found or revoked." }, { status: 401 });
    }

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "A JSON event body is required." }, { status: 400 });
    }
    const supportedSources = ["bank_sms", "google_pay", "phonepe", "paytm", "bhim", "other", "test"];
    const source = typeof body.source === "string" && supportedSources.includes(body.source) ? body.source : "";
    if (!source) return NextResponse.json({ error: "Unsupported event source." }, { status: 400 });

    const message = safeText(body.message ?? body.notification ?? body.text);
    const title = safeText(body.title, 180);
    const sender = safeText(body.sender ?? body.address, 120);
    const appName = safeText(body.app ?? body.app_name, 100);
    const receivedAt = safeText(body.received_at, 80);
    if (!message || looksLikeOtp([title, message].filter(Boolean).join(" "))) {
      return NextResponse.json({ ok: true, accepted: true, stored: false, discarded: true });
    }

    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_notification_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND revoked_at IS NULL",
      args: [String(connection.id)]
    });
    await db.execute({
      sql: "INSERT INTO macrodroid_forwarded_events (id, merchant_uid, connection_id, source, app_name, sender, title, message, received_at, device_label) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [String(connection.merchant_uid), String(connection.id), source, appName || null, sender || null, title || null, message, receivedAt || null, String(connection.device_label || "UPI Gateway Companion")]
    });

    return NextResponse.json({
      ok: true,
      accepted: true,
      stored: true,
      mode: "archive_only",
      paymentStatusChanged: false,
      message: "UPI app event stored. This archive-only endpoint does not reconcile or mark payments paid."
    });
  } catch (error) {
    console.error("Android UPI event archive failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not store the Android app event." }, { status: 500 });
  }
}
