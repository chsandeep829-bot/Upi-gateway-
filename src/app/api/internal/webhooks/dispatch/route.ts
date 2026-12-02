import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { decryptSecret } from "@/lib/crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const maxDuration = 20;

function isAllowedDestination(raw: string): URL | null {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" || url.hash) return null;
    if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") ||
        host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".test") ||
        host.endsWith(".invalid") || host.endsWith(".example") || host.includes(":") ||
        /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return null;
    return url;
  } catch { return null; }
}

export async function POST(request: Request) {
  const expected = process.env.WEBHOOK_DISPATCH_SECRET || "";
  const supplied = request.headers.get("authorization") || "";
  if (expected.length < 32 || supplied !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db = getTurso();
  const due = await db.execute({
    sql: `SELECT d.id, d.webhook_id, d.merchant_uid, d.event_id, d.event_type, d.payload_json,
                 d.attempt_count, w.url, w.secret_ciphertext
          FROM webhook_deliveries d
          JOIN webhook_endpoints w ON w.id = d.webhook_id AND w.merchant_uid = d.merchant_uid
          WHERE d.status = 'pending' AND d.next_attempt_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
            AND w.enabled = 1
          ORDER BY d.created_at ASC LIMIT 10`
  });

  let delivered = 0;
  let retried = 0;
  let failed = 0;
  for (const row of due.rows) {
    const id = String(row.id);
    const claim = await db.execute({
      sql: "UPDATE webhook_deliveries SET status = 'processing', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'pending'",
      args: [id]
    });
    if (Number(claim.rowsAffected) === 0) continue;

    const destination = isAllowedDestination(String(row.url));
    let responseStatus: number | null = null;
    let errorText = "";
    try {
      if (!destination) throw new Error("Webhook destination failed HTTPS/public-host validation.");
      const payload = String(row.payload_json);
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const secret = decryptSecret(String(row.secret_ciphertext));
      const signature = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
      const response = await fetch(destination.toString(), {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "UPI-Gateway-Webhooks/1.0",
          "X-Webhook-Id": String(row.event_id),
          "X-Webhook-Event": String(row.event_type),
          "X-Webhook-Timestamp": timestamp,
          "X-Webhook-Signature": `sha256=${signature}`
        },
        body: payload
      });
      responseStatus = response.status;
      if (response.status >= 200 && response.status < 300) {
        await db.execute({
          sql: "UPDATE webhook_deliveries SET status = 'succeeded', attempt_count = attempt_count + 1, response_status = ?, last_error = '', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
          args: [response.status, id]
        });
        delivered += 1;
        continue;
      }
      errorText = response.status >= 300 && response.status < 400
        ? "Redirect responses are not followed."
        : `Webhook receiver returned HTTP ${response.status}.`;
    } catch (error) {
      errorText = error instanceof Error ? error.message.slice(0, 300) : "Webhook delivery failed.";
    }

    const nextAttempt = Number(row.attempt_count) + 1;
    const terminal = nextAttempt >= 5;
    const delaySeconds = [60, 300, 900, 3600, 21600][Math.min(nextAttempt - 1, 4)];
    await db.execute({
      sql: `UPDATE webhook_deliveries
            SET status = ?, attempt_count = ?, response_status = ?,
                next_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now', ?),
                last_error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ?`,
      args: [terminal ? "failed" : "pending", nextAttempt, responseStatus, `+${delaySeconds} seconds`, errorText, id]
    });
    if (terminal) failed += 1;
    else retried += 1;
  }

  const telegramDue = await db.execute({
    sql: `SELECT d.id, d.destination_id, d.merchant_uid, d.event_id, d.payload_json,
                 d.attempt_count, t.chat_id, t.bot_token_ciphertext
          FROM telegram_deliveries d
          JOIN telegram_destinations t ON t.id = d.destination_id AND t.merchant_uid = d.merchant_uid
          WHERE d.status = 'pending' AND d.next_attempt_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
            AND t.enabled = 1
          ORDER BY d.created_at ASC LIMIT 10`
  });

  let telegramDelivered = 0;
  let telegramRetried = 0;
  let telegramFailed = 0;
  for (const row of telegramDue.rows) {
    const id = String(row.id);
    const claim = await db.execute({
      sql: "UPDATE telegram_deliveries SET status = 'processing', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status = 'pending'",
      args: [id]
    });
    if (Number(claim.rowsAffected) === 0) continue;

    let errorText = "";
    try {
      const token = decryptSecret(String(row.bot_token_ciphertext));
      const event = JSON.parse(String(row.payload_json)) as {
        eventId?: string; sourceType?: string; packageName?: string; postedAt?: number
      };
      const category = event.sourceType === "upi" ? "UPI app" : "Payment provider";
      const packageName = typeof event.packageName === "string" ? event.packageName.slice(0, 120) : "Unknown app";
      const date = Number.isFinite(Number(event.postedAt))
        ? new Date(Number(event.postedAt)).toISOString()
        : "Unknown time";
      const message = [
        "Payment app notification detected",
        "Source: " + category,
        "App: " + packageName,
        "Time: " + date,
        "Event ID: " + String(event.eventId || row.event_id),
        "",
        "This is an app-notification signal only, not proof of payment. Verify the transaction with your payment provider."
      ].join("\n");

      const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: String(row.chat_id), text: message, disable_web_page_preview: true })
      });
      const result = await response.json().catch(() => null) as { ok?: boolean } | null;
      if (!response.ok || !result?.ok) throw new Error("Telegram delivery was rejected.");
      await db.execute({
        sql: "UPDATE telegram_deliveries SET status = 'succeeded', attempt_count = attempt_count + 1, last_error = '', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
        args: [id]
      });
      telegramDelivered += 1;
      continue;
    } catch {
      // Never persist provider response bodies or request URLs; they may contain secrets.
      errorText = "Telegram delivery failed. Check the bot and destination settings.";
    }

    const nextAttempt = Number(row.attempt_count) + 1;
    const terminal = nextAttempt >= 5;
    const delaySeconds = [60, 300, 900, 3600, 21600][Math.min(nextAttempt - 1, 4)];
    await db.execute({
      sql: `UPDATE telegram_deliveries
            SET status = ?, attempt_count = ?,
                next_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now', ?),
                last_error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ?`,
      args: [terminal ? "failed" : "pending", nextAttempt, "+" + delaySeconds + " seconds", errorText, id]
    });
    if (terminal) telegramFailed += 1;
    else telegramRetried += 1;
  }

  return NextResponse.json({
    processed: due.rows.length + telegramDue.rows.length,
    delivered,
    retried,
    failed,
    telegramDelivered,
    telegramRetried,
    telegramFailed
  });
}
