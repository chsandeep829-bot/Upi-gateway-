import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";

function safeText(value: unknown, max = 1200): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max) : "";
}
function looksLikeOtp(text: string): boolean {
  return /\b(otp|one[- ]time password|verification code|security code|login code|passcode)\b/i.test(text)
    || /\b\d{4,8}\b.*\b(valid for|expires|do not share|never share)\b/i.test(text);
}
export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+([^\s]+)\s*$/i);
    const token = match?.[1]?.trim() || "";
    if (!token || token.length < 40 || token.length > 200) {
      return NextResponse.json({ error: "Unauthorized device token. Generate a fresh token in Connect Merchant." }, { status: 401 });
    }
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const db = getTurso();
    const found = await db.execute({
      sql: "SELECT id, merchant_uid, device_label FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [tokenHash]
    });
    const connection = found.rows[0];
    if (!connection) {
      return NextResponse.json({ error: "Device token not found or revoked. Generate a new token and replace the one saved in the Android app." }, { status: 401 });
    }
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "A JSON event body is required." }, { status: 400 });
    const source = body.source === "bank_sms" ? "bank_sms" : body.source === "google_pay" ? "google_pay" : body.source === "test" ? "test" : "";
    if (!source) return NextResponse.json({ error: "Unsupported event source." }, { status: 400 });
    const isTest = body.test === true || source === "test";
    const message = safeText(body.message ?? body.notification ?? body.text);
    const title = safeText(body.title, 180);
    const sender = safeText(body.sender ?? body.address, 120);
    const appName = safeText(body.app ?? body.app_name, 100);
    const receivedAt = safeText(body.received_at, 80);
    const shouldDiscard = !isTest && (!message || looksLikeOtp([title, message].filter(Boolean).join(" ")));
    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_notification_at = CASE WHEN ? = 1 THEN last_notification_at ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE id = ? AND revoked_at IS NULL",
      args: [isTest ? 1 : 0, String(connection.id)]
    });
    let autoAcceptedOrderRef: string | null = null;
    if (!isTest && !shouldDiscard) {
      await db.execute({
        sql: "INSERT INTO macrodroid_forwarded_events (id, merchant_uid, connection_id, source, app_name, sender, title, message, received_at, device_label) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [String(connection.merchant_uid), String(connection.id), source, appName || null, sender || null, title || null, message, receivedAt || null, String(connection.device_label || "Android Notification Forwarder")]
      });
      const combinedText = [title, message].filter(Boolean).join(" ");
      const refMatch = combinedText.match(/\bMBG[-_\s]*[A-Z0-9]{6,}\b/i);
      const amountMatch = combinedText.match(/[₹]\s*([\d,]+(?:\.\d{1,2})?)/);
      if (refMatch && amountMatch) {
        const normalizedRef = refMatch[0].toUpperCase().replace(/[^A-Z0-9]/g, "");
        const amountMinor = Math.round(Number(amountMatch[1].replace(/,/g, "")) * 100);
        if (Number.isSafeInteger(amountMinor) && amountMinor > 0) {
          const candidates = await db.execute({
            sql: "SELECT id, order_ref, amount_minor, description FROM payment_links WHERE merchant_uid = ? AND payment_status = 'pending' AND status = 'active' AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 1000",
            args: [String(connection.merchant_uid)]
          });
          const order = candidates.rows.find(row => String(row.order_ref || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === normalizedRef && Number(row.amount_minor) === amountMinor);
          if (order) {
            const acceptedAt = new Date().toISOString();
            const notificationId = "notification:" + createHash("sha256").update(combinedText).digest("hex").slice(0, 32);
            const accepted = await db.execute({
              sql: "UPDATE payment_links SET payment_status = 'paid', paid_at = ?, provider_transaction_id = ?, last_reconciled_at = ?, updated_at = ? WHERE id = ? AND merchant_uid = ? AND payment_status = 'pending' AND status = 'active'",
              args: [acceptedAt, notificationId, acceptedAt, acceptedAt, String(order.id), String(connection.merchant_uid)]
            });
            if (Number(accepted.rowsAffected) > 0) {
              autoAcceptedOrderRef = String(order.order_ref);
              const subscriptionMeta = String(order.description || "").match(/^PREMIUM_SUBSCRIPTION\\|plan=(starter|growth|business)\\|cycle=(monthly|yearly)\\|uid=([A-Za-z0-9_-]+)$/);
              if (subscriptionMeta && subscriptionMeta[3] === String(connection.merchant_uid)) {
                const [, planCode, billingCycle] = subscriptionMeta;
                const periodEnd = new Date(Date.now() + (billingCycle === "yearly" ? 365 : 30) * 24 * 60 * 60 * 1000).toISOString();
                await db.execute({ sql: "UPDATE merchant_subscriptions SET plan_code=?, billing_cycle=?, status='active', pending_plan_code=NULL, pending_billing_cycle=NULL, current_period_end=?, updated_at=? WHERE merchant_uid=? AND pending_plan_code=? AND pending_billing_cycle=?", args: [planCode, billingCycle, periodEnd, acceptedAt, String(connection.merchant_uid), planCode, billingCycle] });
                await db.execute({ sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json) VALUES (lower(hex(randomblob(16))),?,'subscription.notification_payment_matched',?,?)", args: [String(connection.merchant_uid), String(connection.merchant_uid), JSON.stringify({ orderRef: String(order.order_ref), amountMinor, planCode, billingCycle, method: "matched_android_notification" })] });
              }
            }
          }
        }
      }
    }
    return NextResponse.json({ ok: true, accepted: true, stored: !isTest && !shouldDiscard, discarded: shouldDiscard, kind: isTest ? "test" : source, paymentVerified: false, autoAccepted: Boolean(autoAcceptedOrderRef), autoAcceptedOrderRef, acceptanceMethod: autoAcceptedOrderRef ? "matched_android_notification" : null });
  } catch (error) {
    console.error("Android notification webhook failed:", error);
    return NextResponse.json({ error: "Could not accept the device event." }, { status: 500 });
  }
}