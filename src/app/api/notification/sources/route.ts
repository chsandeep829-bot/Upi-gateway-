import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

const PACKAGE_PATTERN = /^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validatePackages(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 30) throw new Error("Each source list must contain at most 30 apps.");
  const names = [...new Set(value.map((item) => typeof item === "string" ? item.trim() : ""))];
  if (names.some((name) => !PACKAGE_PATTERN.test(name))) throw new Error("A selected app has an invalid package name.");
  return names;
}

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  const unauthorized = message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Notification source API error:", error);
  return NextResponse.json({ error: unauthorized ? "Please sign in again." : message }, { status: unauthorized ? 401 : 400 });
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const deviceId = new URL(request.url).searchParams.get("deviceId");
    if (!deviceId || !UUID_PATTERN.test(deviceId)) return NextResponse.json({ error: "A valid deviceId is required." }, { status: 400 });
    const result = await getTurso().execute({
      sql: "SELECT category, package_name, enabled FROM notification_sources WHERE merchant_uid = ? AND device_id = ? ORDER BY category, package_name",
      args: [identity.uid, deviceId]
    });
    return NextResponse.json({ sources: result.rows.map((row) => ({
      category: String(row.category),
      packageName: String(row.package_name),
      enabled: Number(row.enabled) === 1
    })) });
  } catch (error) { return fail(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json() as Record<string, unknown>;
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    if (!UUID_PATTERN.test(deviceId)) return NextResponse.json({ error: "A valid deviceId is required." }, { status: 400 });
    const upiPackages = validatePackages(body.upiPackages);
    const providerPackages = validatePackages(body.providerPackages).filter((name) => !upiPackages.includes(name));
    const db = getTurso();

    await db.execute({
      sql: "DELETE FROM notification_sources WHERE merchant_uid = ? AND device_id = ?",
      args: [identity.uid, deviceId]
    });
    for (const [category, names] of [["upi", upiPackages], ["provider", providerPackages]] as const) {
      for (const packageName of names) {
        await db.execute({
          sql: "INSERT INTO notification_sources (id, merchant_uid, device_id, category, package_name) VALUES (?, ?, ?, ?, ?)",
          args: [randomUUID(), identity.uid, deviceId, category, packageName]
        });
      }
    }
    return NextResponse.json({ ok: true, upiCount: upiPackages.length, providerCount: providerPackages.length });
  } catch (error) { return fail(error); }
}
