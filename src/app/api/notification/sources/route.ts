import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyNotificationIdentity } from "@/lib/device-auth";

export const runtime = "nodejs";

const PACKAGE_PATTERN = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validatePackages(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) throw new Error("Each source list must be an array of at most 30 package names.");
  const names = [...new Set(value.map((item) => typeof item === "string" ? item.trim() : ""))];
  if (names.some((name) => !PACKAGE_PATTERN.test(name))) throw new Error("A source contains an invalid Android package name.");
  return names;
}

export async function GET(request: Request) {
  try {
    const identity = await verifyNotificationIdentity(request);
    const deviceId = new URL(request.url).searchParams.get("deviceId");
    if (!deviceId || !UUID_PATTERN.test(deviceId)) return NextResponse.json({ error: "A valid deviceId is required." }, { status: 400 });
    if (identity.device && identity.deviceId !== deviceId) return NextResponse.json({ error: "This device can only access its own source list." }, { status: 403 });
    const result = await getTurso().execute({
      sql: "SELECT category, package_name, enabled FROM notification_sources WHERE merchant_uid = ? AND device_id = ? ORDER BY category, package_name",
      args: [identity.uid, deviceId]
    });
    return NextResponse.json({ sources: result.rows.map((row) => ({
      category: String(row.category),
      packageName: String(row.package_name),
      enabled: Number(row.enabled) === 1
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : message }, { status: message === "UNAUTHORIZED" ? 401 : 400 });
  }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyNotificationIdentity(request);
    const body = await request.json() as Record<string, unknown>;
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    if (!UUID_PATTERN.test(deviceId)) return NextResponse.json({ error: "A valid deviceId is required." }, { status: 400 });
    if (identity.device && identity.deviceId !== deviceId) return NextResponse.json({ error: "This device can only update its own source list." }, { status: 403 });
    const upiPackages = validatePackages(body.upiPackages);
    const providerPackages = validatePackages(body.providerPackages).filter((name) => !upiPackages.includes(name));
    const db = getTurso();
    const merchant = await db.execute({ sql: "SELECT uid FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
    if (!merchant.rows[0]) return NextResponse.json({ error: "Create your merchant profile in the web dashboard first." }, { status: 409 });

    await db.execute({
      sql: "DELETE FROM notification_sources WHERE merchant_uid = ? AND device_id = ?",
      args: [identity.uid, deviceId]
    });
    for (const packageName of upiPackages) {
      await db.execute({
        sql: "INSERT INTO notification_sources (id, merchant_uid, device_id, category, package_name) VALUES (?, ?, ?, 'upi', ?)",
        args: [randomUUID(), identity.uid, deviceId, packageName]
      });
    }
    for (const packageName of providerPackages) {
      await db.execute({
        sql: "INSERT INTO notification_sources (id, merchant_uid, device_id, category, package_name) VALUES (?, ?, ?, 'provider', ?)",
        args: [randomUUID(), identity.uid, deviceId, packageName]
      });
    }
    return NextResponse.json({ ok: true, upiCount: upiPackages.length, providerCount: providerPackages.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : message }, { status: message === "UNAUTHORIZED" ? 401 : 400 });
  }
}
