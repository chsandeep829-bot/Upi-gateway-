import { NextResponse } from "next/server";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { hashDeviceCredential, verifyDeviceBearer } from "@/lib/device-auth";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function pairingHash(code: string) {
  const pepper = process.env.DEVICE_PAIRING_SECRET;
  if (!pepper || pepper.length < 32) throw new Error("DEVICE_PAIRING_SECRET is not configured.");
  return createHash("sha256").update(pepper).update(":").update(code).digest("hex");
}


export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT device_id, device_label, paired_at, last_seen_at FROM notification_devices WHERE merchant_uid = ? AND revoked_at IS NULL ORDER BY paired_at DESC",
      args: [identity.uid]
    });
    return NextResponse.json({ devices: result.rows.map((row) => ({
      deviceId: String(row.device_id),
      label: String(row.device_label),
      pairedAt: String(row.paired_at),
      lastSeenAt: String(row.last_seen_at)
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load devices.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : "Could not load paired devices." }, { status: message === "UNAUTHORIZED" ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;

    if (body.action === "device_create") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
      const deviceToken = typeof body.deviceToken === "string" ? body.deviceToken : "";
      if (!/^\\d{8}$/.test(code) || !UUID_PATTERN.test(deviceId) || deviceToken.length < 40 || deviceToken.length > 200) {
        return NextResponse.json({ error: "Invalid pairing request." }, { status: 400 });
      }
      const db = getTurso();
      const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const ipHash = hashDeviceCredential("pairing-ip:" + ip);
      await db.execute({
        sql: "INSERT INTO notification_pairing_rate_limits (ip_hash, window_started_at, attempts) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 1) ON CONFLICT(ip_hash) DO UPDATE SET attempts = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END",
        args: [ipHash]
      });
      const rate = await db.execute({ sql: "SELECT attempts FROM notification_pairing_rate_limits WHERE ip_hash = ? LIMIT 1", args: [ipHash] });
      if (Number(rate.rows[0]?.attempts ?? 0) > 10) return NextResponse.json({ created: false, error: "Too many pairing requests. Wait 10 minutes." }, { status: 429 });
      await db.execute({ sql: "UPDATE notification_device_pairing_requests SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE device_id = ? AND claimed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')", args: [deviceId] });
      await db.execute({
        sql: "INSERT INTO notification_device_pairing_requests (id, device_id, code_hash, token_hash, expires_at) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 minutes'))",
        args: [randomBytes(16).toString("hex"), deviceId, pairingHash(code), hashDeviceCredential(deviceToken)]
      });
      return NextResponse.json({ created: true, expiresInSeconds: 300 });
    }

    if (body.action === "device_status") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
      if (!/^\\d{8}$/.test(code) || !UUID_PATTERN.test(deviceId)) return NextResponse.json({ claimed: false, error: "Invalid pairing request." }, { status: 400 });
      const db = getTurso();
      const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const ipHash = hashDeviceCredential("pairing-ip:" + ip);
      await db.execute({
        sql: "INSERT INTO notification_pairing_rate_limits (ip_hash, window_started_at, attempts) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 1) ON CONFLICT(ip_hash) DO UPDATE SET attempts = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END",
        args: [ipHash]
      });
      const rate = await db.execute({ sql: "SELECT attempts FROM notification_pairing_rate_limits WHERE ip_hash = ? LIMIT 1", args: [ipHash] });
      if (Number(rate.rows[0]?.attempts ?? 0) > 60) return NextResponse.json({ claimed: false, error: "Too many status checks. Wait 10 minutes." }, { status: 429 });
      const row = await db.execute({
        sql: "SELECT claimed_at, expires_at FROM notification_device_pairing_requests WHERE device_id = ? AND code_hash = ? LIMIT 1",
        args: [deviceId, pairingHash(code)]
      });
      if (!row.rows[0]) return NextResponse.json({ claimed: false, expired: true, error: "Pairing code not found. Generate a new code." }, { status: 404 });
      if (String(row.rows[0].expires_at) <= new Date().toISOString() && !row.rows[0].claimed_at) return NextResponse.json({ claimed: false, expired: true, error: "Pairing code expired. Generate a new code." }, { status: 410 });
      return NextResponse.json({ claimed: Boolean(row.rows[0].claimed_at) });
    }

    if (body.action === "claim") {
      const identity = await verifyFirebaseBearer(request);
      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!/^\\d{8}$/.test(code)) return NextResponse.json({ claimed: false, error: "Enter the 8-digit code shown in the Android app." }, { status: 400 });
      const db = getTurso();
      const clientIp = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const ipHash = hashDeviceCredential("pairing-ip:" + clientIp);
      await db.execute({
        sql: "INSERT INTO notification_pairing_rate_limits (ip_hash, window_started_at, attempts) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 1) ON CONFLICT(ip_hash) DO UPDATE SET attempts = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END",
        args: [ipHash]
      });
      const rate = await db.execute({ sql: "SELECT attempts FROM notification_pairing_rate_limits WHERE ip_hash = ? LIMIT 1", args: [ipHash] });
      if (Number(rate.rows[0]?.attempts ?? 0) > 10) return NextResponse.json({ claimed: false, error: "Too many pairing attempts. Wait 10 minutes." }, { status: 429 });
      const merchant = await db.execute({ sql: "SELECT uid FROM merchants WHERE uid = ? LIMIT 1", args: [identity.uid] });
      if (!merchant.rows[0]) return NextResponse.json({ claimed: false, error: "Create your merchant profile first." }, { status: 409 });
      const candidate = await db.execute({
        sql: "SELECT id, device_id, token_hash FROM notification_device_pairing_requests WHERE code_hash = ? AND merchant_uid IS NULL AND claimed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND attempts < 5 LIMIT 1",
        args: [pairingHash(code)]
      });
      const pending = candidate.rows[0];
      if (!pending) return NextResponse.json({ claimed: false, error: "Code not found, expired, or already claimed. Check the Android app and try again." }, { status: 404 });
      const claimed = await db.execute({
        sql: "UPDATE notification_device_pairing_requests SET merchant_uid = ?, claimed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid IS NULL AND claimed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        args: [identity.uid, String(pending.id)]
      });
      if (Number(claimed.rowsAffected) !== 1) return NextResponse.json({ claimed: false, error: "This code was claimed already. Generate a new one." }, { status: 409 });
      await db.execute({
        sql: "INSERT INTO notification_devices (device_id, merchant_uid, token_hash, device_label) VALUES (?, ?, ?, 'Android Notification Forwarder') ON CONFLICT(device_id) DO UPDATE SET merchant_uid = excluded.merchant_uid, token_hash = excluded.token_hash, device_label = excluded.device_label, paired_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), revoked_at = NULL",
        args: [String(pending.device_id), identity.uid, String(pending.token_hash)]
      });
      return NextResponse.json({ claimed: true, deviceId: String(pending.device_id) });
    }
\n    if (body.action === "create") {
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

    if (body.action === "revoke") {
      const device = await verifyDeviceBearer(request);
      await getTurso().execute({
        sql: "UPDATE notification_devices SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE device_id = ? AND merchant_uid = ? AND revoked_at IS NULL",
        args: [device.deviceId, device.uid]
      });
      return NextResponse.json({ revoked: true });
    }

    if (body.action === "verify") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
      if (!/^\d{8}$/.test(code) || !UUID_PATTERN.test(deviceId)) {
        return NextResponse.json({ verified: false, error: "Enter the 8-digit code shown in your UPI Gateway dashboard." }, { status: 400 });
      }
      const db = getTurso();
      const clientIp = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const ipHash = hashDeviceCredential("pairing-ip:" + clientIp);
      await db.execute({
        sql: "INSERT INTO notification_pairing_rate_limits (ip_hash, window_started_at, attempts) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 1) ON CONFLICT(ip_hash) DO UPDATE SET attempts = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE window_started_at END",
        args: [ipHash]
      });
      const rate = await db.execute({ sql: "SELECT attempts FROM notification_pairing_rate_limits WHERE ip_hash = ? LIMIT 1", args: [ipHash] });
      if (Number(rate.rows[0]?.attempts ?? 0) > 10) return NextResponse.json({ verified: false, error: "Too many verification attempts. Wait 10 minutes before trying again." }, { status: 429 });
      const candidates = await db.execute({
        sql: "SELECT id, merchant_uid, code_hash, attempts FROM notification_pairing_codes WHERE consumed_at IS NULL AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY created_at DESC LIMIT 100",
        args: []
      });
      const submittedHash = pairingHash(code);
      const match = candidates.rows.find((row) => Number(row.attempts) < 5 && String(row.code_hash) === submittedHash);
      if (!match) {
        return NextResponse.json({ verified: false, error: "Verification failed. Check the code and try again. The code may be incorrect, expired or already used." }, { status: 400 });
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
