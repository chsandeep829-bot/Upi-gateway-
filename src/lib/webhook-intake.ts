type DbResult = { rows: Array<Record<string, unknown>>; rowsAffected?: number };
type DbExecutor = { execute(input: { sql: string; args?: unknown[] }): Promise<DbResult> };
export type WebhookDb = DbExecutor & {
  transaction(mode: "write"): Promise<DbExecutor & { commit(): Promise<void>; rollback(): Promise<void> }>;
};

type Dependencies = { secret?: string; providerCode?: string; db: WebhookDb | (() => WebhookDb) };

function json(body: Record<string, unknown>, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function validSignature(raw: string, header: string, secret: string) {
  if (!/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const suppliedHex = header.slice(7);
  const actual = new Uint8Array(suppliedHex.match(/.{2}/g)!.map(pair => Number.parseInt(pair, 16)));
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ actual[index];
  return difference === 0;
}

export async function handlePaymentWebhook(request: Request, deps: Dependencies): Promise<Response> {
  const secret = (deps.secret || "").trim();
  const configuredProvider = (deps.providerCode || "").trim();
  if (!secret || !configuredProvider) return json({ error: "Webhook configuration absent" }, 503);

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 64 * 1024) return json({ error: "Payload too large" }, 413);
  if (!(await validSignature(rawBody, request.headers.get("X-Payment-Signature") || "", secret))) {
    return json({ error: "Invalid signature" }, 401);
  }

  let event: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid object");
    event = parsed as Record<string, unknown>;
  } catch { return json({ error: "Invalid JSON payload" }, 400); }

  const stringField = (key: string) => typeof event[key] === "string" ? (event[key] as string).trim() : "";
  const eventId = stringField("eventId");
  const eventType = stringField("eventType");
  const orderRef = stringField("orderRef");
  const transactionId = stringField("transactionId");
  const providerCode = stringField("providerCode");
  const merchantAccountId = stringField("merchantAccountId");
  const amountMinor = event.amountMinor;
  const currency = stringField("currency");
  if (!eventId || eventId.length > 128 || !["payment.succeeded", "payment.failed", "payment.pending"].includes(eventType) ||
      !orderRef || orderRef.length > 100 || !Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0 ||
      !currency || !transactionId || transactionId.length > 160 ||
      !providerCode || providerCode.length > 64 || !merchantAccountId || merchantAccountId.length > 160) {
    return json({ error: "Invalid webhook payload" }, 400);
  }
  if (providerCode !== configuredProvider) return json({ error: "Provider mismatch" }, 403);

  const db = typeof deps.db === "function" ? deps.db() : deps.db;
  const duplicate = await db.execute({ sql: "SELECT event_id FROM webhook_events WHERE event_id = ? LIMIT 1", args: [eventId] });
  if (duplicate.rows.length) return json({ accepted: true, duplicate: true, paid: false }, 200);

  const found = await db.execute({
    sql: `SELECT o.id, o.merchant_uid, o.amount_minor, o.currency, COALESCE(o.webhook_provider_code,o.provider_code) AS provider_code,
                 o.provider_account_id, o.status, p.payment_status
          FROM payment_orders o LEFT JOIN payment_links p ON p.id = o.id
          WHERE o.provider_order_id = ? LIMIT 1`,
    args: [orderRef]
  });
  const order = found.rows[0];
  if (!order) return json({ error: "Order not found" }, 404);
  if (String(order.provider_code) !== providerCode || !order.provider_account_id ||
      String(order.provider_account_id) !== merchantAccountId) return json({ error: "Merchant account mismatch" }, 403);
  if (currency !== "INR" || currency !== String(order.currency) || Number(amountMinor) !== Number(order.amount_minor)) {
    return json({ error: "Amount or currency mismatch" }, 409);
  }

  const now = new Date().toISOString();
  const tx = await db.transaction("write");
  try {
    const inserted = await tx.execute({
      sql: `INSERT OR IGNORE INTO webhook_events
        (id,event_id,event_type,order_ref,order_id,merchant_uid,amount_minor,currency,transaction_id,
         provider_code,merchant_account_id,review_status,raw_payload,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,'needs_review',?,?)`,
      args: [crypto.randomUUID(), eventId, eventType, orderRef, String(order.id), String(order.merchant_uid),
        Number(amountMinor), currency, transactionId, providerCode, merchantAccountId, rawBody, now]
    });
    if (!Number(inserted.rowsAffected)) {
      await tx.commit();
      return json({ accepted: true, duplicate: true, paid: false }, 200);
    }

    if (eventType === "payment.succeeded") {
      await tx.execute({
        sql: `UPDATE payment_orders SET status='needs_review', reconciliation_status='needs_review',
              webhook_transaction_id=?, updated_at=?
              WHERE id=? AND status NOT IN ('paid','refunded') AND reconciliation_status NOT IN ('operator_approved','operator_rejected')`,
        args: [transactionId, now, String(order.id)]
      });
      await tx.execute({
        sql: `UPDATE payment_links SET payment_status='needs_review',last_reconciled_at=?,updated_at=?
              WHERE id=? AND payment_status NOT IN ('paid','refunded')
                AND EXISTS (SELECT 1 FROM payment_orders WHERE id=? AND status NOT IN ('paid','refunded')
                  AND reconciliation_status NOT IN ('operator_approved','operator_rejected'))`,
        args: [now, now, String(order.id), String(order.id)]
      });
    }
    await tx.execute({
      sql: "INSERT INTO audit_events (id,merchant_uid,event_type,actor_uid,metadata_json,created_at) VALUES (?,?,?,?,?,?)",
      args: [crypto.randomUUID(), String(order.merchant_uid), "payment.webhook_received", "provider-webhook",
        JSON.stringify({ eventId, eventType, orderRef, transactionId, providerCode, amountMinor: Number(amountMinor), paid: false }), now]
    });
    // Queue a merchant-facing event only when a destination is enabled at intake time.
    // The outgoing event explicitly reports that settlement is still under review.
    await tx.execute({
      sql: `INSERT OR IGNORE INTO webhook_deliveries
        (id,event_id,merchant_uid,status,attempts,next_attempt_at,created_at,updated_at)
        SELECT ?, ?, ?, 'pending', 0, ?, ?, ?
        FROM merchant_webhook_destinations
        WHERE merchant_uid = ? AND enabled = 1 AND endpoint_url <> '' AND secret_ciphertext IS NOT NULL`,
      args: [crypto.randomUUID(), eventId, String(order.merchant_uid), now, now, now, String(order.merchant_uid)]
    });
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }

  return json({
    accepted: true, paid: false, status: eventType === "payment.succeeded" ? "needs_review" : eventType,
    eventId, orderRef
  }, 202);
}
