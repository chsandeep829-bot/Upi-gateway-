import { NextResponse } from "next/server";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { decryptSecret, createWebhookDispatcherToken } from "@/lib/crypto";
import { validatePublicWebhookUrl } from "@/lib/webhook-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DeliveryRow = Record<string, unknown>;

function authorized(request: Request) {
  const supplied = request.headers.get("authorization") || "";
  const expected = `Bearer ${createWebhookDispatcherToken()}`;
  const left = Buffer.from(supplied);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function retryAt(attempt: number, now: Date) {
  const delaysSeconds = [60, 300, 900, 3600, 21600, 86400];
  const seconds = delaysSeconds[Math.min(Math.max(attempt - 1, 0), delaysSeconds.length - 1)];
  return new Date(now.getTime() + seconds * 1000).toISOString();
}

async function sendOne(db: ReturnType<typeof getTurso>, id: string) {
  const now = new Date();
  const nowIso = now.toISOString();
  const leaseUntil = new Date(now.getTime() + 60_000).toISOString();

  const claim = await db.execute({
    sql: `UPDATE webhook_deliveries
          SET status='sending', locked_until=?, updated_at=?
          WHERE id=? AND (
            (status IN ('pending','retrying','paused') AND next_attempt_at<=?)
            OR (status='sending' AND locked_until<=?)
          )`,
    args: [leaseUntil, nowIso, id, nowIso, nowIso]
  });
  if (!Number(claim.rowsAffected)) return "skipped";

  const result = await db.execute({
    sql: `SELECT d.id,d.event_id,d.attempts,e.event_type,e.order_ref,e.amount_minor,e.currency,
                 e.transaction_id,e.provider_code,e.created_at,dst.endpoint_url,dst.secret_ciphertext,dst.enabled
          FROM webhook_deliveries d
          JOIN webhook_events e ON e.event_id=d.event_id
          LEFT JOIN merchant_webhook_destinations dst ON dst.merchant_uid=d.merchant_uid
          WHERE d.id=? LIMIT 1`,
    args: [id]
  });
  const row = result.rows[0] as DeliveryRow | undefined;
  if (!row || Number(row.enabled) !== 1 || !row.endpoint_url || !row.secret_ciphertext) {
    await db.execute({
      sql: "UPDATE webhook_deliveries SET status='paused',locked_until=NULL,updated_at=? WHERE id=? AND status='sending'",
      args: [nowIso, id]
    });
    return "paused";
  }

  const attempt = Number(row.attempts || 0) + 1;
  let responseStatus: number | null = null;
  let failure = "";

  try {
    const endpoint = new URL(validatePublicWebhookUrl(String(row.endpoint_url)));
    const secret = decryptSecret(String(row.secret_ciphertext));
    const payload = {
      id: String(row.event_id),
      type: "payment.provider_event_received",
      createdAt: String(row.created_at),
      data: {
        sourceEventType: String(row.event_type),
        orderRef: String(row.order_ref),
        amountMinor: Number(row.amount_minor),
        currency: String(row.currency),
        transactionId: String(row.transaction_id),
        providerCode: String(row.provider_code),
        reviewStatus: "needs_review",
        paymentConfirmed: false
      }
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": `sha256=${signature}`,
          "X-Webhook-Event": payload.type,
          "X-Webhook-Id": payload.id,
          "Idempotency-Key": payload.id,
          "User-Agent": "UPI-Gateway-Webhook/1.0"
        },
        body: rawBody
      });
      responseStatus = response.status;
      if (response.ok) {
        await db.execute({
          sql: `UPDATE webhook_deliveries
                SET status='delivered',attempts=?,last_http_status=?,last_error=NULL,
                    delivered_at=?,locked_until=NULL,updated_at=? WHERE id=? AND status='sending'`,
          args: [attempt, responseStatus, nowIso, nowIso, id]
        });
        return "delivered";
      }
      failure = response.status >= 300 && response.status < 400
        ? "Endpoint redirected the webhook; configure the final HTTPS URL."
        : `Receiver returned HTTP ${response.status}.`;
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    failure = error instanceof Error && error.name === "AbortError"
      ? "Receiver timed out after 8 seconds."
      : error instanceof Error ? error.message.slice(0, 240) : "Delivery failed.";
  }

  const terminal = attempt >= 8;
  await db.execute({
    sql: `UPDATE webhook_deliveries
          SET status=?,attempts=?,next_attempt_at=?,locked_until=NULL,last_http_status=?,
              last_error=?,updated_at=? WHERE id=? AND status='sending'`,
    args: [terminal ? "failed" : "retrying", attempt, terminal ? nowIso : retryAt(attempt, now),
      responseStatus, failure.slice(0, 300), nowIso, id]
  });
  return terminal ? "failed" : "retrying";
}

export async function POST(request: Request) {
  try {
    if (!authorized(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const db = getTurso();
    const due = await db.execute({
      sql: `SELECT d.id FROM webhook_deliveries d
            JOIN merchant_webhook_destinations dst ON dst.merchant_uid=d.merchant_uid
            WHERE dst.enabled=1 AND dst.endpoint_url<>'' AND dst.secret_ciphertext IS NOT NULL
              AND (
                (d.status IN ('pending','retrying','paused') AND d.next_attempt_at<=?)
                OR (d.status='sending' AND d.locked_until<=?)
              )
            ORDER BY d.created_at ASC LIMIT 20`,
      args: [new Date().toISOString(), new Date().toISOString()]
    });

    const counts = { delivered: 0, retrying: 0, failed: 0, paused: 0, skipped: 0 };
    for (const row of due.rows) {
      const outcome = await sendOne(db, String(row.id));
      counts[outcome as keyof typeof counts]++;
    }

    return NextResponse.json({ ok: true, processed: due.rows.length, counts }, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch (error) {
    console.error("Webhook dispatcher failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Webhook dispatch failed." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
