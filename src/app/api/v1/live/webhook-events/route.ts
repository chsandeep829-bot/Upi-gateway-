import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { authenticateLiveApiKey } from "@/lib/api-auth";
import { enforceLiveApiRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const identity = await authenticateLiveApiKey(request);
    const rate = await enforceLiveApiRateLimit(identity.apiKeyId);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Live API rate limit exceeded.", retryAfterSeconds: rate.retryAfter },
        { status: 429, headers: { "Retry-After": String(rate.retryAfter), "Cache-Control": "no-store" } }
      );
    }

    const url = new URL(request.url);
    const requestedLimit = Number(url.searchParams.get("limit") || "10");
    const limit = Number.isInteger(requestedLimit) ? Math.min(20, Math.max(1, requestedLimit)) : 10;
    const result = await getTurso().execute({
      sql: `SELECT event_id,event_type,order_ref,amount_minor,currency,transaction_id,review_status,created_at
            FROM webhook_events
            WHERE merchant_uid=?
            ORDER BY created_at DESC
            LIMIT ?`,
      args: [identity.merchantUid, limit]
    });

    const events = result.rows.map((row) => ({
      eventId: String(row.event_id),
      eventType: String(row.event_type),
      orderRef: String(row.order_ref),
      amountMinor: Number(row.amount_minor),
      currency: String(row.currency),
      transactionId: String(row.transaction_id),
      reviewStatus: String(row.review_status),
      createdAt: String(row.created_at)
    }));

    return NextResponse.json({ events, count: events.length }, {
      headers: { "Cache-Control": "no-store", "X-RateLimit-Limit": String(rate.limit), "X-RateLimit-Remaining": String(rate.remaining) }
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    if (!unauthorized) console.error("Live webhook event listing failed:", error);
    return NextResponse.json(
      { error: unauthorized ? "A valid, active live API key is required." : "Could not retrieve webhook events." },
      { status: unauthorized ? 401 : 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
