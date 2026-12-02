import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PACKAGE_PATTERN = /^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$/;

function responseError(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  const unauthorized = message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Notification API error:", error);
  return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not process notification metadata." }, { status: unauthorized ? 401 : 400 });
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json() as Record<string, unknown>;
    const eventId = typeof body.eventId === "string" ? body.eventId : "";
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    const packageName = typeof body.packageName === "string" ? body.packageName : "";
    const category = body.sourceType === "upi" || body.sourceType === "provider" ? body.sourceType : "";
    const postedAt = Number(body.postedAt);
    if (!UUID_PATTERN.test(eventId) || !UUID_PATTERN.test(deviceId) || !PACKAGE_PATTERN.test(packageName) ||
        !category || !Number.isSafeInteger(postedAt) || postedAt <= 0 || postedAt > Date.now() + 300000) {
      return NextResponse.json({ error: "Invalid notification metadata." }, { status: 400 });
    }

    const db = getTurso();
    const allowed = await db.execute({
      sql: "SELECT id FROM notification_sources WHERE merchant_uid = ? AND device_id = ? AND category = ? AND package_name = ? AND enabled = 1 LIMIT 1",
      args: [identity.uid, deviceId, category, packageName]
    });
    if (!allowed.rows[0]) return NextResponse.json({ error: "This app is not enabled as a notification source for this device." }, { status: 403 });

    const recent = await db.execute({
      sql: "SELECT COUNT(*) AS total FROM notification_events WHERE merchant_uid = ? AND device_id = ? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')",
      args: [identity.uid, deviceId]
    });
    if (Number(recent.rows[0]?.total ?? 0) >= 120) {
      return NextResponse.json({ error: "Notification event rate limit reached. Try again shortly." }, { status: 429 });
    }

    await db.execute({
      sql: "INSERT OR IGNORE INTO notification_events (event_id, merchant_uid, device_id, category, package_name, posted_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [eventId, identity.uid, deviceId, category, packageName, postedAt]
    });
    return NextResponse.json({ accepted: true, eventId });
  } catch (error) { return responseError(error); }
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const limitValue = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isInteger(limitValue) ? Math.max(1, Math.min(100, limitValue)) : 50;
    const result = await getTurso().execute({
      sql: "SELECT event_id, device_id, category, package_name, posted_at, created_at FROM notification_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT ?",
      args: [identity.uid, limit]
    });
    return NextResponse.json({ events: result.rows.map((row) => ({
      eventId: String(row.event_id),
      deviceId: String(row.device_id),
      category: String(row.category),
      packageName: String(row.package_name),
      postedAt: Number(row.posted_at),
      receivedAt: String(row.created_at)
    })) });
  } catch (error) { return responseError(error); }
}
