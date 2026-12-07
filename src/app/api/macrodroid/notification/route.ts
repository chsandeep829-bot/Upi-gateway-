import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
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
function extractPayerName(text: string): string {
  const paidYou = text.match(/\b([A-Za-z][A-Za-z .'-]{1,78}?)\s+paid\s+you\b/i)?.[1];
  if (paidYou) return safeText(paidYou.replace(/[.,:;]+$/, ""), 100);
  const fromName = text.match(/\bfrom\s+([A-Za-z][A-Za-z .'-]{1,78})/i)?.[1];
  return fromName ? safeText(fromName.replace(/[.,:;]+$/, ""), 100) : "";
}
function parsePayment(text: string, structured: Record<string, unknown> = {}) {
  // MBG-SUPPORT is a shared campaign reference, never a unique payment order ID.
  const notificationOrderRef = text.match(/\bMBG[-_\s]*(?!SUPPORT\b)[A-Z0-9]{6,}\b/i)?.[0] || "";
  const structuredOrderRef = safeText(structured.order_id ?? structured.order_ref, 80);
  const ref = notificationOrderRef || (/^MBG[-_\s]*SUPPORT$/i.test(structuredOrderRef) ? "" : structuredOrderRef);
  // Prefer the amount immediately following GPay's "Paid you" title.
  const paidYouText = text.match(/\bpaid\s+you\b([\s\S]{0,240})/i)?.[1] || "";
  const amountText = paidYouText.match(/(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i)?.[1]
    || text.match(/(?:₹|INR\s*|Rs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i)?.[1] || "";
  const structuredAmount = typeof structured.amount === "number" || typeof structured.amount === "string"
    ? Number(String(structured.amount).replace(/,/g, "").trim()) : NaN;
  const amount = amountText ? Number(amountText.replace(/,/g, "")) : structuredAmount;
  const amountMinor = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
  const utr = text.match(/\b(?:UTR|RRN)\s*[:#-]?\s*([A-Z0-9]{8,30})\b/i)?.[1]?.toUpperCase() || "";
  const phonepeTransactionId = text.match(/\bPhonePe\s+Transaction\s+ID\s*[:#-]?\s*([A-Z0-9]{8,40})\b/i)?.[1]?.toUpperCase() || "";
  const genericTransactionRef = text.match(/\b(?:GOOGLE\s*PAY\s+)?(?:UPI\s+)?(?:TRANSACTION\s*(?:ID|REF(?:ERENCE)?)|TXN\s*(?:ID|REF)|UPI\s*(?:REF(?:ERENCE)?|TXN(?:\s*ID)?))\s*[:#-]?\s*([A-Z0-9]{8,40})\b/i)?.[1]?.toUpperCase() || "";
  const transactionRef = phonepeTransactionId || genericTransactionRef || utr
    || safeText(structured.utr ?? structured.transaction_id, 80);
  const successful = /\b(?:transaction|payment)\s+(?:is\s+)?successful\b|\bpaid successfully\b/i.test(text);
  const incoming = /\b(received|credited|you got|money received|payment received|paid\s+you|paid to you|has sent you|upi credit|cashback received)\b/i.test(text);
  return { orderRef: ref, normalizedRef: normalizeOrderRef(ref), amountMinor, transactionRef, utr, phonepeTransactionId, successful, incoming };
}
function addPeriod(from: Date, cycle: string): string {
  const end = new Date(from);
  if (cycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  return end.toISOString();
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
    const source = body.source === "bank_sms" ? "bank_sms" : body.source === "google_pay" ? "google_pay" : body.source === "phonepe" ? "phonepe" : body.source === "paytm" ? "paytm" : body.source === "bhim" ? "bhim" : body.source === "other" ? "other" : body.source === "upi_notification" ? "upi_notification" : body.source === "test" ? "test" : "";
    if (!source) return NextResponse.json({ error: "Unsupported event source." }, { status: 400 });
    const isTest = body.test === true || source === "test";
    const screenText = safeText(body.screen, 12000);
    const rawNotificationText = safeText(body.message ?? body.notification ?? body.text, 12000);
    // Android forwarder sends extracted fields as a JSON string inside message.
    let notificationDetails: Record<string, unknown> = {};
    if (rawNotificationText.startsWith("{")) {
      try {
        const parsedDetails = JSON.parse(rawNotificationText);
        if (parsedDetails && typeof parsedDetails === "object" && !Array.isArray(parsedDetails)) {
          notificationDetails = parsedDetails as Record<string, unknown>;
        }
      } catch { /* Retain the original notification text. */ }
    }
    const originalNotificationText = safeText(
      notificationDetails.notification_all_text
        ?? notificationDetails.notification_text
        ?? notificationDetails.notification_big_text
        ?? rawNotificationText,
      8000
    );
    const message = safeText([originalNotificationText, screenText].filter(Boolean).join("\n"), 12000);
    const title = safeText(body.title, 180);
    const sender = safeText(body.sender ?? body.address, 120);
    const packageName = safeText(body.package ?? body.package_name ?? notificationDetails.package_name ?? body.sender, 180);
    // The device token is merchant-scoped authentication. Do not reject an event
    // because a forwarder version omits Android package metadata or uses sender
    // for the notification's payer name. Source labels are informational only.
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

      const parsed = parsePayment(combinedText, {
        order_id: body.order_id ?? notificationDetails.order_id,
        order_ref: body.order_ref ?? notificationDetails.order_ref,
        amount: body.amount ?? notificationDetails.amount,
        utr: body.utr ?? notificationDetails.utr,
        transaction_id: body.transaction_id ?? notificationDetails.transaction_id
      });
      // Contribution notifications are recorded separately from order matching.
      // This is enabled only for the admin-owned campaign and uses the incoming amount
      // plus notification fingerprint; a payer name is shown only when supplied by Android.
      const hasContributionReference = /\bMBG[-_\s]*SUPPORT\b/i.test(message);
      if (parsed.incoming && parsed.amountMinor > 0 && hasContributionReference) {
        const activeCampaign = await db.execute({
          sql: "SELECT id FROM contribution_campaigns WHERE merchant_uid=? AND active=1 ORDER BY created_at DESC LIMIT 1",
          args: [String(connection.merchant_uid)]
        });
        const campaign = activeCampaign.rows[0];
        if (campaign) {
          const nameFromText = extractPayerName(message);
          const suppliedName = safeText(
            notificationDetails.payer_name ?? notificationDetails.sender_name ??
            notificationDetails.from_name ?? notificationDetails.payer ?? nameFromText,
            100
          );
          // Use the Android event timestamp as part of the dedupe key. Two real
          // payments can have identical payer/text/amount and no UTR; retries of
          // the same forwarded event retain the same received_at timestamp.
          const eventTimestamp = receivedAt
            || safeText(notificationDetails.captured_at, 80)
            || safeText(notificationDetails.notification_post_time, 80);
          const fingerprint = createHash("sha256")
            .update([title, message, parsed.amountMinor, parsed.transactionRef, eventTimestamp].join("\\n"), "utf8")
            .digest("hex");
          await db.execute({
            sql: "INSERT OR IGNORE INTO contributions (id,campaign_id,contributor_name,amount_minor,transaction_ref,notification_hash,notification_text) VALUES (?,?,?,?,?,?,?)",
            args: [randomUUID(), String(campaign.id), suppliedName || "Contributor", parsed.amountMinor, parsed.transactionRef || null, fingerprint, message.slice(0, 4000)]
          });
        }
      }

      // Merchant-configured notification matching: mark paid only when this authenticated
      // device reports the exact server-created order reference AND exact amount.
      // Transaction reference is saved when present, but is not required by this rule.
      if (parsed.orderRef && parsed.normalizedRef && Number.isSafeInteger(parsed.amountMinor) &&
          parsed.amountMinor > 0 && parsed.incoming) {
        const candidates = await db.execute({
          sql: "SELECT id, order_ref, amount_minor, description, expires_at, payment_status FROM payment_links WHERE merchant_uid = ? AND status = 'active' AND order_ref IS NOT NULL AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 1000",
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
          const now = new Date();
          const nowIso = now.toISOString();
          const tx = await db.transaction("write");
          try {
            const current = await tx.execute({
              sql: "SELECT id, merchant_uid, amount_minor, currency, description, payment_status, status FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
              args: [String(order.id), String(connection.merchant_uid)]
            });
            const currentOrder = current.rows[0];
            if (!currentOrder || String(currentOrder.status) !== "active" ||
                !["pending", "pending_verification"].includes(String(currentOrder.payment_status)) ||
                Number(currentOrder.amount_minor) !== parsed.amountMinor) {
              await tx.rollback();
              paymentStatus = String(currentOrder?.payment_status || "pending");
            } else {
              let transactionRefAlreadyUsed = false;
              if (parsed.transactionRef) {
                const duplicate = await tx.execute({
                  sql: "SELECT id FROM payment_links WHERE id<>? AND (provider_transaction_id=? OR utr=?) LIMIT 1",
                  args: [String(order.id), parsed.transactionRef, parsed.utr || parsed.transactionRef]
                });
                transactionRefAlreadyUsed = duplicate.rows.length > 0;
              }
              if (transactionRefAlreadyUsed) {
                await tx.rollback();
                mismatch = "transaction_reference_already_used";
              } else {
                if (parsed.transactionRef) {
                  await tx.execute({
                    sql: "UPDATE payment_links SET payment_status='paid',provider_transaction_id=COALESCE(provider_transaction_id,?),utr=COALESCE(utr,?),paid_at=?,last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND status='active' AND payment_status IN ('pending','pending_verification')",
                    args: [parsed.transactionRef, parsed.utr || null, nowIso, nowIso, nowIso, String(order.id), String(connection.merchant_uid)]
                  });
                } else {
                  await tx.execute({
                    sql: "UPDATE payment_links SET payment_status='paid',paid_at=?,last_reconciled_at=?,updated_at=? WHERE id=? AND merchant_uid=? AND status='active' AND payment_status IN ('pending','pending_verification')",
                    args: [nowIso, nowIso, nowIso, String(order.id), String(connection.merchant_uid)]
                  });
                }

                const refreshed = await tx.execute({
                  sql: "SELECT payment_status,description FROM payment_links WHERE id=? AND merchant_uid=? LIMIT 1",
                  args: [String(order.id), String(connection.merchant_uid)]
                });
                const paidRow = refreshed.rows[0];
                if (String(paidRow?.payment_status) === "paid") {
                await tx.execute({
                  sql: "UPDATE payment_orders SET status='paid',reconciliation_status='auto_matched',provider_transaction_id=COALESCE(?,provider_transaction_id),updated_at=? WHERE id=? AND merchant_uid=?",
                  args: [parsed.transactionRef || null, nowIso, String(order.id), String(connection.merchant_uid)]
                });
                await tx.execute({
                  sql: "INSERT INTO transactions (id,merchant_uid,order_id,provider_transaction_id,amount_minor,currency,status,provider_payload_json) VALUES (?,?,?,?,?,'INR','succeeded',?)",
                  args: [randomUUID(), String(connection.merchant_uid), String(order.id), parsed.transactionRef || null, parsed.amountMinor,
                    JSON.stringify({ source, orderRef: String(order.order_ref), notificationMatched: true, transactionReferencePresent: !!parsed.transactionRef, utr: parsed.utr || null, phonepeTransactionId: parsed.phonepeTransactionId || null })]
                });

                const premium = String(paidRow.description || "").match(/^PREMIUM_SUBSCRIPTION\|plan=(starter|growth|business)\|cycle=(monthly|yearly)\|uid=(.+)$/);
                if (premium && premium[3] === String(connection.merchant_uid)) {
                  const planCode = premium[1];
                  const cycle = premium[2];
                  await tx.execute({
                    sql: "INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid,plan_code,billing_cycle,status) VALUES (?,'free','monthly','active')",
                    args: [String(connection.merchant_uid)]
                  });
                  await tx.execute({
                    sql: "UPDATE merchant_subscriptions SET plan_code=?,billing_cycle=?,status='active',pending_plan_code=NULL,pending_billing_cycle=NULL,current_period_end=?,updated_at=? WHERE merchant_uid=?",
                    args: [planCode, cycle, addPeriod(now, cycle), nowIso, String(connection.merchant_uid)]
                  });
                  premiumActivated = true;
                }
                await tx.execute({
                  sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json,created_at) VALUES (?,?,?,?,?,?)",
                  args: [randomUUID(), String(connection.merchant_uid), "payment.notification_auto_matched", String(connection.merchant_uid),
                    JSON.stringify({ orderRef: String(order.order_ref), amountMinor: parsed.amountMinor, source, transactionReferencePresent: !!parsed.transactionRef, premiumActivated }), nowIso]
                });
                matchedOrderRef = String(order.order_ref);
                paymentStatus = "paid";
              } else {
                await tx.rollback();
                paymentStatus = String(paidRow?.payment_status || "pending");
              }
              if (paymentStatus === "paid") await tx.commit();
            }
            }
          } catch (error) {
            await tx.rollback().catch(() => undefined);
            throw error;
          }
        }
      }
    }

    const autoAccepted = paymentStatus === "paid";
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
      verification: autoAccepted ? "server_order_reference_and_exact_amount_notification_match" : "pending_notification_match",
      message: autoAccepted
        ? "The authenticated device notification matched the exact server-created order reference and amount. The order was marked paid using the merchant-configured notification matching rule; this is not independent bank settlement confirmation."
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
