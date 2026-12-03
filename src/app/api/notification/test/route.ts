import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyDeviceBearer } from "@/lib/device-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    // Only a paired Android device can create a test event.
    const identity = await verifyDeviceBearer(request);
    const eventId = randomUUID();
    const db = getTurso();
    await db.execute({
      sql: "INSERT INTO notification_test_events (event_id, merchant_uid, device_id, event_type) VALUES (?, ?, ?, 'TEST_NOTIFICATION')",
      args: [eventId, identity.uid, identity.deviceId]
    });
    return NextResponse.json({
      accepted: true,
      eventId,
      eventType: "TEST_NOTIFICATION",
      isTest: true,
      paymentStatus: "NOT_A_PAYMENT"
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json(
      { error: unauthorized ? "This device is not paired. Reconnect it in UroRelay." : "Could not record the test notification." },
      { status: unauthorized ? 401 : 500 }
    );
  }
}
