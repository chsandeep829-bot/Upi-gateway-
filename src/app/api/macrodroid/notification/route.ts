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
function normalizeOrderRef(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function parsePayment(text: string) {
  const ref = text.match(/\bMBG[-_\s]*[A-Z0-9]{6,}\b/i)?.[0] || "";
  const amountText = text.match(/(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i)?.[1] || "";
  const amount = amountText ? Number(amountText.replace(/,/g, "")) : NaN;
  const amountMinor = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
  const utr = text.match(/\b(?:UTR|RRN)\s*[:#-]?\s*([A-Z0-9]{8,30})\b/i)?.[1]?.toUpperCase() || "";
  const phonepeTransactionId = text.match(/\bPhonePe\s+Transaction\s+ID\s*[:#-]?\s*([A-Z0-9]{8,40})\b/i)?.[1]?.toUpperCase() || "";
  const genericTransactionRef = text.match(/\b(?:GOOGLE\s*PAY\s+)?(?:UPI\s+)?(?:TRANSACTION\s*(?:ID|REF(?:ERENCE)?)|TXN\s*(?:ID|REF)|UPI\s*(?:REF(?:ERENCE)?|TXN(?:\s*ID)?))\s*[:#-]?\s*([A-Z0-9]{8,40})\b/i)?.[1]?.toUpperCase() || "";
  const transactionRef = phonepeTransactionId || genericTransactionRef || utr;
  const successful = /\b(?:transaction|payment)\s+(?:is\s+)?successful\b|\bpaid successfully\b/i.test(text);
  return { orderRef: ref, normalizedRef: normalizeOrderRef(ref), amountMinor, transactionRef, utr, phonepeTransactionId, successful };
}

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const authMatch = authorization.match(/^Bearer\s+([^\s]+)\s*$/i);
    const token = authMatch?.[1]?.trim() || "";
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
    const contentType = request.headers.get("content-type") || "";
    let body: Record<string, unknown> | null = null;
    if (contentType.toLowerCase().includes("application/json")) {
      body = await request.json().catch(() => null) as Record<string, unknown> | null;
    } else {
      const raw = await request.text();
      if (raw.trim()) {
        const lines = raw.split(/\r?\n/);
        body = {};
        let screenStarted = false;
        const screenLines: string[] = [];
        for (const line of lines) {
          if (screenStarted) { screenLines.push(line); continue; }
          const match = line.match(/^([a-z_]+)=(.*)$/i);
          if (!match) continue;
          const key = match[1].toLowerCase();
          if (key === "screen") { screenStarted = true; screenLines.push(match[2]); }
          else body[key] = match[2];
        }
        if (screenStarted) body.screen = screenLines.join("\n");
      }
    }
    if (!body || typeof body !== "object") return NextResponse.json({ error: "A JSON or supported text/plain event body is required." }, { status: 400 });
    const source = body.source === "bank_sms" ? "bank_sms" : body.source === "google_pay" ? "google_pay" : body.source === "phonepe" ? "phonepe" : body.source === "test" ? "test" : "";
    if (!source) return NextResponse.json({ error: "Unsupported event source." }, { status: 400 });
    const isTest = body.test === true || source === "test";
    const screenText = safeText(body.screen, 12000);
    const notificationText = safeText(body.message ?? body.notification ?? body.text, 4000);
    const message = safeText([notificationText, screenText].filter(Boolean).join("\n"), 12000);
    const title = safeText(body.title, 180);
    const sender = safeText(body.sender ?? body.address, 120);
    const packageName = safeText(body.package ?? body.package_name, 180);
    if (source === "google_pay" && packageName !== "com.google.android.apps.nbu.paisa.user") {
      return NextResponse.json({ error: "Google Pay events must come from the official Google Pay Android package." }, { status: 403 });
    }
    const appName = safeText(body.app ?? body.app_name ?? (source === "phonepe" ? "PhonePe" : source === "google_pay" ? "Google Pay" : ""), 100);
    const receivedAt = safeText(body.received_at, 80);
    const combinedText = [title, message].filter(Boolean).join("\n");
    const shouldDiscard = !isTest && (!message || looksLikeOtp(combinedText));
    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_notification_at = CASE WHEN ? = 1 THEN last_notification_at ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE id = ? AND revoked_at IS NULL",
      args: [isTest ? 1 : 0, String(connection.id)]
    });

    let matchedOrderRef: string | null = null;
    let paymentStatus: string | null = null;
    let premiumActivated = false;
    let mismatch: string | null = null;

    if (!isTest && !shouldDiscard) {
      await db.execute({
        sql: "INSERT INTO macrodroid_forwarded_events (id, merchant_uid, connection_id, source, app_name, sender, title, message, received_at, device_label) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        args: [String(connection.merchant_uid), String(connection.id), source, appName || null, sender || null, title || null, message, receivedAt || null, String(connection.device_label || "Android Notification Forwarder")]
      });

      const parsed = parsePayment(combinedText);
      // A device notification can identify a candidate order, but it is not
      // independent proof of bank settlement. Never mark an order paid here.
      if (parsed.orderRef && parsed.normalizedRef && Number.isSafeInteger(parsed.amountMinor) &&
          parsed.amountMinor > 0 && (source !== "phonepe" || parsed.successful)) {
        const candidates = await db.execute({
          sql: "SELECT id, order_ref, amount_minor, expires_at, payment_status FROM payment_links WHERE merchant_uid = ? AND status = 'active' AND order_ref IS NOT NULL AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 1000",
          args: [String(connection.merchant_uid)]
        });
        const order = candidates.rows.find(row => normalizeOrderRef(String(row.order_ref || "")) === parsed.normalizedRef);
        if (order && Number(order.amount_minor) !== parsed.amountMinor) {
          mismatch = "amount_mismatch";
          matchedOrderRef = String(order.order_ref);
        } else if (order && String(order.payment_status) === "paid") {
          matchedOrderRef = String(order.order_ref);
          paymentStatus = "paid";
        } else if (order && ["pending", "pending_verification"].includes(String(order.payment_status || "pending")) && Date.parse(String(order.expires_at)) > Date.now()) {
          const nowIso = new Date().toISOString();
          const tx = await db.transaction("write");
          try {
            const current = await tx.execute({
              sql: "SELECT id, amount_minor, payment_status, status FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
              args: [String(order.id), String(connection.merchant_uid)]
            });
            const currentOrder = current.rows[0];
            if (!currentOrder || String(currentOrder.status) !== "active" ||
                !["pending", "pending_verification"].includes(String(currentOrder.payment_status)) ||
                Number(currentOrder.amount_minor) !== parsed.amountMinor) {
              await tx.rollback();
              paymentStatus = String(currentOrder?.payment_status || "pending");
            } else {
              const duplicate = parsed.transactionRef
                ? await tx.execute({
                    sql: "SELECT id FROM payment_links WHERE id<>? AND (provider_transaction_id=? OR utr=?) LIMIT 1",
                    args: [String(order.id), parsed.transactionRef, parsed.utr || parsed.transactionRef]
                  })
                : { rows: [] as unknown[] };
              if (duplicate.rows.length) {
                await tx.rollback();
                mismatch = "transaction_reference_already_used";
              } else {
                await tx.execute({
                  sql: "UPDATE payment_links SET payment_status='pending_verification',last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND status='active' AND payment_status IN ('pending','pending_verification')",
                  args: [nowIso, nowIso, String(order.id), String(connection.merchant_uid)]
                });
                await tx.execute({
                  sql: "UPDATE payment_orders SET status='pending_verification',reconciliation_status='notification_match',updated_at=? WHERE id=? AND merchant_uid=? AND status IN ('created','pending','pending_verification')",
                  args: [nowIso, String(order.id), String(connection.merchant_uid)]
                });
                await tx.commit();
                matchedOrderRef = String(order.order_ref);
                paymentStatus = "pending_verification";
              }
            }
          } catch (error) {
            await tx.rollback().catch(() => undefined);
            throw error;
          }
        }
      }
    }

    const autoAccepted = false;
    return NextResponse.json({
      ok: true,
      accepted: true,
      stored: !isTest && !shouldDiscard,
      discarded: shouldDiscard,
      kind: isTest ? "test" : source,
      matchedOrderRef,
      amountMatched: !!matchedOrderRef && !mismatch,
      autoAccepted,
      paymentStatus,
      premiumActivated,
      mismatch,
      verification: paymentStatus === "pending_verification" ? "notification_order_and_amount_match_waiting_for_bank_confirmation" : "pending_notification_match",
      message: paymentStatus === "pending_verification"
        ? "The notification matched the order reference and exact amount. The order is awaiting trusted bank or payment-provider confirmation; it is not marked paid yet."
        : mismatch === "amount_mismatch"
          ? "The order reference matched, but the amount did not. The order remains pending."
          : mismatch === "transaction_reference_already_used"
            ? "This transaction reference was already associated with another order. The order remains pending."
            : "Notification stored. No exact pending order-and-amount match was accepted."
    });
  } catch (error) {
    console.error("Android notification webhook failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not accept the device event." }, { status: 500 });
  }
}
