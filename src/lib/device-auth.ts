import "server-only";
import { createHmac } from "node:crypto";
import { getTurso } from "@/lib/turso";

function secret() {
  const value = process.env.DEVICE_PAIRING_SECRET;
  if (!value || value.length < 32) throw new Error("DEVICE_PAIRING_SECRET must be configured with at least 32 characters.");
  return value;
}

export function hashDeviceCredential(value: string) {
  return createHmac("sha256", secret()).update(value).digest("hex");
}

export async function verifyDeviceBearer(request: Request) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Device\s+(.+)$/i);
  if (!match) throw new Error("UNAUTHORIZED");
  const token = match[1].trim();
  if (token.length < 40 || token.length > 200) throw new Error("UNAUTHORIZED");
  const tokenHash = hashDeviceCredential(token);
  const result = await getTurso().execute({
    sql: "SELECT merchant_uid, device_id FROM notification_devices WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
    args: [tokenHash]
  });
  const row = result.rows[0];
  if (!row) throw new Error("UNAUTHORIZED");
  await getTurso().execute({
    sql: "UPDATE notification_devices SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE device_id = ? AND revoked_at IS NULL",
    args: [String(row.device_id)]
  });
  return { uid: String(row.merchant_uid), deviceId: String(row.device_id) };
}

export async function verifyNotificationIdentity(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (/^Device\s+/i.test(header)) return { ...(await verifyDeviceBearer(request)), device: true };
  const { verifyFirebaseBearer } = await import("@/lib/firebase-admin");
  const identity = await verifyFirebaseBearer(request);
  return { uid: identity.uid, deviceId: null as string | null, device: false };
}
