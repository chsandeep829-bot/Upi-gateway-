import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { authenticateTestApiKey } from "@/lib/api-auth";
import { recordAuditEvent } from "@/lib/audit";
import { enforceTestApiRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

function errorResponse(error: unknown) {
  const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Test order API request failed:", error);
  return NextResponse.json(
    { error: unauthorized ? "A valid, active test API key is required." : "The test order request could not be completed." },
    { status: unauthorized ? 401 : 500 }
  );
}

/**
 * Creates a test-only order. This endpoint never initiates a UPI payment,
 * contacts a bank, or moves funds.
 */
export async function POST(request: Request) {
  try {
    const identity = await authenticateTestApiKey(request);
    const rate = await enforceTestApiRateLimit(identity.apiKeyId);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Test API rate limit exceeded. Try again shortly.", retryAfterSeconds: rate.retryAfter },
        { status: 429, headers: { "Retry-After": String(rate.retryAfter), "X-RateLimit-Limit": String(rate.limit), "X-RateLimit-Remaining": "0" } }
      );
    }
    const idempotencyKey = request.headers.get("idempotency-key") || "";
    if (!/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "Provide an Idempotency-Key header (8–100 safe characters)." }, { status: 400 });
    }

    const body = await request.json().catch(() => ({})) as { amountMinor?: unknown; currency?: unknown; description?: unknown };
    const amountMinor = body.amountMinor;
    const currency = typeof body.currency === "string" ? body.currency.toUpperCase() : "INR";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 120) : "";
    if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor < 100 || Number(amountMinor) > 100000000) {
      return NextResponse.json({ error: "amountMinor must be an integer from 100 to 100000000 (paise)." }, { status: 400 });
    }
    if (currency !== "INR") return NextResponse.json({ error: "The test adapter currently supports INR only." }, { status: 400 });

    const db = getTurso();
    const proposedId = randomUUID();
    const testOrderRef = 'TEST-' + randomUUID().slice(0, 12).toUpperCase();
    const merchantAccountId = identity.merchantUid;
    const webhookProviderCode = (process.env.PAYMENT_PROVIDER_CODE || '').trim();
    await db.execute({
      sql: `INSERT INTO payment_orders
            (id, merchant_uid, provider_code, provider_order_id, amount_minor, currency, status, idempotency_key, provider_account_id, webhook_provider_code)
            VALUES (?, ?, 'demo', ?, ?, 'INR', 'test_created', ?, ?, ?)
            ON CONFLICT(merchant_uid, idempotency_key) DO NOTHING`,
      args: [proposedId, identity.merchantUid, testOrderRef, Number(amountMinor), idempotencyKey, merchantAccountId, webhookProviderCode || null]
    });

    const result = await db.execute({
      sql: "SELECT id, provider_order_id, provider_account_id, amount_minor, currency, status, provider_code, created_at FROM payment_orders WHERE merchant_uid = ? AND idempotency_key = ? LIMIT 1",
      args: [identity.merchantUid, idempotencyKey]
    });
    const order = result.rows[0];
    if (!order) throw new Error("Could not create or retrieve the test order.");
    if (Number(order.amount_minor) !== Number(amountMinor)) {
      return NextResponse.json({ error: "This idempotency key was already used with a different amount." }, { status: 409 });
    }
    if (String(order.id) === proposedId) {
      await recordAuditEvent(identity.merchantUid, identity.merchantUid, "test_order.created", {
        orderId: proposedId,
        amountMinor: Number(amountMinor),
        description
      });
    }
    const created = String(order.id) === proposedId;
    return NextResponse.json({
      order: {
        id: order.id,
        orderRef: order.provider_order_id,
        merchantAccountId: order.provider_account_id || merchantAccountId,
        amountMinor: Number(order.amount_minor),
        currency: order.currency,
        status: order.status,
        mode: "test",
        paymentInitiated: false,
        createdAt: order.created_at
      },
      idempotentReplay: !created
    }, {
      status: created ? 201 : 200,
      headers: {
        "X-RateLimit-Limit": String(rate.limit),
        "X-RateLimit-Remaining": String(rate.remaining)
      }
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Retrieves only the authenticated merchant's test order. */
export async function GET(request: Request) {
  try {
    const identity = await authenticateTestApiKey(request);
    const rate = await enforceTestApiRateLimit(identity.apiKeyId);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Test API rate limit exceeded. Try again shortly.", retryAfterSeconds: rate.retryAfter },
        { status: 429, headers: { "Retry-After": String(rate.retryAfter), "X-RateLimit-Limit": String(rate.limit), "X-RateLimit-Remaining": "0" } }
      );
    }
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id || id.length > 80) return NextResponse.json({ error: "A valid order id query parameter is required." }, { status: 400 });
    const result = await getTurso().execute({
      sql: "SELECT id, amount_minor, currency, status, provider_code, created_at, updated_at FROM payment_orders WHERE id = ? AND merchant_uid = ? AND provider_code = 'demo' LIMIT 1",
      args: [id, identity.merchantUid]
    });
    const order = result.rows[0];
    if (!order) return NextResponse.json({ error: "Test order not found." }, { status: 404 });
    return NextResponse.json({
      order: {
        id: order.id,
        amountMinor: Number(order.amount_minor),
        currency: order.currency,
        status: order.status,
        mode: "test",
        paymentInitiated: false,
        createdAt: order.created_at,
        updatedAt: order.updated_at
      }
    }, {
      headers: {
        "X-RateLimit-Limit": String(rate.limit),
        "X-RateLimit-Remaining": String(rate.remaining)
      }
    });
  } catch (error) {
    return errorResponse(error);
  }
}
