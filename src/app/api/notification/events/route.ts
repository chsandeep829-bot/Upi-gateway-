import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyNotificationIdentity } from "@/lib/device-auth";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PACKAGE_PATTERN = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;

function apiError(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  const unauthorized = message === "UNAUTHORIZED";
  return NextResponse.json(
    { error: unauthorized ? "Please pair this listener again or sign in." : "Could not process notification event." },
    { status: unauthorized ? 401 : 500 }
  );
}

export async function POST(request: Request) {
  try {
    const identity = await verifyNotificationIdentity(request);
    // Only a paired Android listener may submit notification events.
    if (!identity.device || !identity.deviceId) {
      return NextResponse.json({ error: "A paired Android notification listener is required." }, { status: 403 });
    }

    const body = await request.json() as Record<string, unknown>;
    const eventId = typeof body.eventId === "string" ? body.eventId : "";
    const eventUid = typeof body.eventUid === "string" ? body.eventUid : eventId;
    const bodyDeviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    const packageName = typeof body.packageName === "string" ? body.packageName : "";
    const postedAt = Number(body.postedAt);
    // Notification content and payment amounts are deliberately not accepted.
    const amountMinor = null;

    if (!UUID_PATTERN.test(eventId) || !UUID_PATTERN.test(eventUid) ||
        bodyDeviceId !== identity.deviceId || !PACKAGE_PATTERN.test(packageName) ||
        !Number.isSafeInteger(postedAt) || postedAt <= 0 ||
        postedAt > Date.now() + 300000 || postedAt < Date.now() - 7 * 24 * 60 * 60 * 1000) {
      return NextResponse.json({ error: "Invalid or stale notification metadata." }, { status: 400 });
    }

    const db = getTurso();
    // The category comes only from the saved source selection, never from the Android payload.
    const allowed = await db.execute({
      sql: "SELECT category FROM notification_sources WHERE merchant_uid = ? AND device_id = ? AND package_name = ? AND enabled = 1 LIMIT 2",
      args: [identity.uid, identity.deviceId, packageName]
    });
    if (allowed.rows.length > 1) {
      return NextResponse.json({ error: "This app is selected under multiple categories. Correct its source selection first." }, { status: 409 });
    }
    const source = allowed.rows[0];
    if (!source) {
      return NextResponse.json({ error: "This app is not enabled in the merchant's notification source list." }, { status: 403 });
    }
    const category = String(source.category);
    if (category !== "upi" && category !== "provider") {
      return NextResponse.json({ error: "Invalid saved notification source category." }, { status: 403 });
    }

    const recent = await db.execute({
      sql: "SELECT COUNT(*) AS total FROM notification_events WHERE merchant_uid = ? AND device_id = ? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')",
      args: [identity.uid, identity.deviceId]
    });
    if (Number(recent.rows[0]?.total ?? 0) >= 120) {
      return NextResponse.json({ error: "Notification event rate limit reached. Try again shortly." }, { status: 429 });
    }

    // INSERT OR IGNORE covers both the merchant/event primary key and the
    // device/event_uid unique index, making client retries idempotent.
    const inserted = await db.execute({
      sql: "INSERT OR IGNORE INTO notification_events (event_id, merchant_uid, device_id, category, package_name, posted_at, event_uid, amount_minor, match_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UNMATCHED')",
      args: [eventId, identity.uid, identity.deviceId, category, packageName, postedAt, eventUid, amountMinor]
    });

    let queued = 0;
    let telegramQueued = 0;
    if (Number(inserted.rowsAffected) > 0) {
      const endpoints = await db.execute({
        sql: "SELECT id FROM webhook_endpoints WHERE merchant_uid = ? AND enabled = 1",
        args: [identity.uid]
      });
      const payload = {
        id: eventId,
        type: "notification.received",
        createdAt: new Date().toISOString(),
        data: { deviceId: identity.deviceId, sourceType: category, packageName, postedAt }
      };
      for (const endpoint of endpoints.rows) {
        const delivery = await db.execute({
          sql: "INSERT OR IGNORE INTO webhook_deliveries (id, webhook_id, merchant_uid, event_id, event_type, payload_json) VALUES (?, ?, ?, ?, 'notification.received', ?)",
          args: [randomUUID(), String(endpoint.id), identity.uid, eventId, JSON.stringify(payload)]
        });
        if (Number(delivery.rowsAffected) > 0) queued += 1;
      }

      // Queue only generic metadata. Raw notification text, amounts, account
      // identifiers and payment references are never included.
      const telegramDestinations = await db.execute({
        sql: "SELECT id FROM telegram_destinations WHERE merchant_uid = ? AND enabled = 1",
        args: [identity.uid]
      });
      const telegramPayload = { eventId, sourceType: category, packageName, postedAt };
      for (const destination of telegramDestinations.rows) {
        const delivery = await db.execute({
          sql: "INSERT OR IGNORE INTO telegram_deliveries (id, destination_id, merchant_uid, event_id, payload_json) VALUES (?, ?, ?, ?, ?)",
          args: [randomUUID(), String(destination.id), identity.uid, eventId, JSON.stringify(telegramPayload)]
        });
        if (Number(delivery.rowsAffected) > 0) telegramQueued += 1;
      }
    }

    return NextResponse.json({
      accepted: true,
      duplicate: Number(inserted.rowsAffected) === 0,
      eventUid,
      sourceCategory: category,
      webhookDeliveriesQueued: queued,
      telegramDeliveriesQueued: telegramQueued,
      contentStored: false,
      amountMetadataStored: false
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: `SELECT event_id, device_id, category, package_name, posted_at, amount_minor, created_at, match_status
            FROM notification_events
            WHERE merchant_uid = ?
            ORDER BY created_at DESC
            LIMIT 100`,
      args: [identity.uid]
    });
    const testResult = await getTurso().execute({
      sql: "SELECT event_id, device_id, event_type, created_at FROM notification_test_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT 25",
      args: [identity.uid]
    });
    const events = [
      ...result.rows.map((row) => ({
        eventId: String(row.event_id),
        deviceId: String(row.device_id),
        category: String(row.category),
        packageName: String(row.package_name),
        postedAt: Number(row.posted_at),
        amountMinor: row.amount_minor === null || row.amount_minor === undefined ? null : Number(row.amount_minor),
        receivedAt: String(row.created_at),
        matchStatus: String(row.match_status || "UNMATCHED"),
        isTest: false
      })),
      ...testResult.rows.map((row) => ({
        eventId: String(row.event_id),
        deviceId: String(row.device_id),
        category: "TEST",
        packageName: "SMS Forwarder test",
        postedAt: Date.parse(String(row.created_at)),
        amountMinor: null,
        receivedAt: String(row.created_at),
        matchStatus: "TEST_ONLY",
        isTest: true
      }))
    ].sort((a, b) => b.postedAt - a.postedAt).slice(0, 100);
    return NextResponse.json({ events }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    return apiError(error);
  }
}
