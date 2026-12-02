import { NextResponse } from "next/server";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { hashDeviceCredential } from "@/lib/device-auth";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function pairingHash(code: string) {
  const pepper = process.env.DEVICE_PAIRING_SECRET;
  if (!pepper || pepper.length < 32) throw new Error("DEVICE_PAIRING_SECRET is not configured.");
  return createHash("sha256").update(pepper).update(":").update(code).digest("hex");
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    if (body.action === "create") {
      const identity = await verifyFirebaseBearer(request);
      const db = getTurso();
      const merchant = await db.execute({ sql: "SELECT uid FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
      if (!merchant.rows[0]) return NextResponse.json({ error: "Create your merchant profile first." }, { status: 409 });
      const code = String(randomInt(0, 100000000)).padStart(8, "0");
      const codeHash = pairingHash(code);
      const id = randomBytes(16).toString("hex");
      await db.execute({ sql: "UPDATE notification_pairing_codes SET consumed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE merchant_uid = ? AND consumed_at IS NULL", args: [identity.uid] });
      await db.execute({
        sql: "INSERT INTO notification_pairing_codes (id, merchant_uid, code_hash, expires_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 minutes'))",
        args: [id, identity.uid, codeHash]
      });
      return NextResponse.json({ code, expiresInSeconds: 300 });
    }

    if (body.action === "verify") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
      if (!/^\d{8}$/.test(code) || !UUID_PATTERN.test(deviceId)) {
        return NextResponse.json({ verified: false, error: "Enter the 8-digit code shown in your UPI Gateway dashboard." }, { status: 400 });
      }
      const db = getTurso();
      const candidates = await db.execute({
        sql: "SELECT id, merchant_uid, code_hash, attempts FROM notification_pairing_codes WHERE consumed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY created_at DESC LIMIT 100",
        args: []
      });
      const submittedHash = pairingHash(code);
      const match = candidates.rows.find((row) => Number(row.attempts) < 5 && String(row.code_hash) === submittedHash);
      if (!match) {
        const attempted = candidates.rows.find((row) => Number(row.attempts) < 5);
        if (attempted) await db.execute({ sql: "UPDATE notification_pairing_codes SET attempts = attempts + 1 WHERE id = ? AND consumed_at IS NULL", args: [String(attempted.id)] });
        return NextResponse.json({ verified: false, error: "Verification failed. Check the code and try again. Codes expire after 5 minutes and allow up to 5 attempts." }, { status: 400 });
      }
      const consumed = await db.execute({
        sql: "UPDATE notification_pairing_codes SET consumed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND consumed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND attempts < 5",
        args: [String(match.id)]
      });
      if (Number(consumed.rowsAffected) !== 1) return NextResponse.json({ verified: false, error: "This code has expired or was already used. Generate a new code." }, { status: 409 });
      const deviceToken = randomBytes(32).toString("base64url");
      await db.execute({
        sql: "INSERT INTO notification_devices (device_id, merchant_uid, token_hash) VALUES (?, ?, ?) ON CONFLICT(device_id) DO UPDATE SET merchant_uid = excluded.merchant_uid, token_hash = excluded.token_hash, paired_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revoked_at = NULL",
        args: [deviceId, String(match.merchant_uid), hashDeviceCredential(deviceToken)]
      });
      return NextResponse.json({ verified: true, deviceToken, merchantUid: String(match.merchant_uid) });
    }
    return NextResponse.json({ error: "Unknown pairing action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pairing failed.";
    const unauthorized = message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in to the merchant dashboard again." : message }, { status: unauthorized ? 401 : 500 });
  }
}
