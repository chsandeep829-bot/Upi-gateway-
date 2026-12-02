import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyNotificationIdentity } from "@/lib/device-auth";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PACKAGE_PATTERN = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;

export async function POST(request: Request) {
  try {
    const identity = await verifyNotificationIdentity(request);
    const body = await request.json() as Record<string, unknown>;
    const eventId = typeof body.eventId === "string" ? body.eventId : "";
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    const packageName = typeof body.packageName === "string" ? body.packageName : "";
    const postedAt = Number(body.postedAt);
    if (!UUID_PATTERN.test(eventId) || !UUID_PATTERN.test(deviceId) || !PACKAGE_PATTERN.test(packageName) ||
        !Number.isSafeInteger(postedAt) || postedAt <= 0 || postedAt > Date.now() + 300000) {
      return NextResponse.json({ error: "Invalid notification metadata." }, { status: 400 });
    }

    if (identity.device && identity.deviceId !== deviceId) {
      return NextResponse.json({ error: "This device can only upload its own notification events." }, { status: 403 });
    }

    const db = getTurso();
    // The server is authoritative for category. Never trust sourceType/category supplied by Android.
    const allowed = await db.execute({
      sql: "SELECT category FROM notification_sources WHERE merchant_uid = ? AND device_id = ? AND package_name = ? AND enabled = 1 LIMIT 2",
      args: [identity.uid, deviceId, packageName]
    });
    if (allowed.rows.length > 1) {
      return NextResponse.json({ error: "This app is enabled under multiple source categories. Keep only one category selected for this app." }, { status: 409 });
    }
    const source = allowed.rows[0];
    if (!source) {
      return NextResponse.json({ error: "Notification source is not enabled for this merchant device." }, { status: 403 });
    }
    const category = String(source.category);
    if (category !== "upi" && category !== "provider") {
      return NextResponse.json({ error: "Notification source category is invalid." }, { status: 403 });
    }

    const recent = await db.execute({
      sql: "SELECT COUNT(*) AS total FROM notification_events WHERE merchant_uid = ? AND device_id = ? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')",
      args: [identity.uid, deviceId]
    });
    if (Number(recent.rows[0]?.total ?? 0) >= 120) {
      return NextResponse.json({ error: "Notification event rate limit reached. Try again shortly." }, { status: 429 });
    }

    const inserted = await db.execute({
      sql: "INSERT OR IGNORE INTO notification_events (event_id, merchant_uid, device_id, category, package_name, posted_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [eventId, identity.uid, deviceId, category, packageName, postedAt]
    });

    let queued = 0;
    if (Number(inserted.rowsAffected) > 0) {
      const endpoints = await db.execute({
        sql: "SELECT id FROM webhook_endpoints WHERE merchant_uid = ? AND enabled = 1",
        args: [identity.uid]
      });
      const payload = {
        id: eventId,
        type: "notification.received",
        createdAt: new Date().toISOString(),
        data: { deviceId, sourceType: category, packageName, postedAt }
      };
      for (const endpoint of endpoints.rows) {
        await db.execute({
          sql: "INSERT OR IGNORE INTO webhook_deliveries (id, webhook_id, merchant_uid, event_id, event_type, payload_json) VALUES (?, ?, ?, ?, 'notification.received', ?)",
          args: [randomUUID(), String(endpoint.id), identity.uid, eventId, JSON.stringify(payload)]
        });
        queued += 1;
      }
    }
    return NextResponse.json({ accepted: true, duplicate: Number(inserted.rowsAffected) === 0, webhookDeliveriesQueued: queued });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : "Could not accept notification event." }, { status: message === "UNAUTHORIZED" ? 401 : 500 });
  }
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT event_id, device_id, category, package_name, posted_at, created_at FROM notification_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT 100",
      args: [identity.uid]
    });
    return NextResponse.json({ events: result.rows.map((row) => ({
      eventId: String(row.event_id),
      deviceId: String(row.device_id),
      category: String(row.category),
      packageName: String(row.package_name),
      postedAt: Number(row.posted_at),
      receivedAt: String(row.created_at)
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : "Could not load notification events." }, { status: message === "UNAUTHORIZED" ? 401 : 500 });
  }
}
