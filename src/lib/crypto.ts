import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function encryptionKey() {
  const value = process.env.APP_ENCRYPTION_KEY || "";
  if (!/^[a-fA-F0-9]{64}$/.test(value)) throw new Error("APP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters.");
  return Buffer.from(value, "hex");
}

export function encryptSecret(plaintext: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(".");
}

export function decryptSecret(payload: string) {
  const [ivText, tagText, encryptedText] = payload.split(".");
  if (!ivText || !tagText || !encryptedText) throw new Error("Invalid encrypted secret.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64")), decipher.final()]).toString("utf8");
}

export function createApiKey(mode: "test" | "live" = "test") {
  const raw = `UPI_GATEWAY_${mode.toUpperCase()}_${randomBytes(32).toString("base64url")}`;
  const hash = createHash("sha256").update(raw).digest("hex");
  return { raw, hash, prefix: raw.slice(0, 24) };
}

export function verifyApiKey(raw: string, expectedHash: string) {
  const actual = createHash("sha256").update(raw).digest();
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}


/** Signs an opaque checkout token. Payment details remain server-side in the database. */
export function signCheckoutToken(token: string) {
  return createHmac("sha256", encryptionKey())
    .update("upi-checkout-link:v1:")
    .update(token)
    .digest("base64url");
}

/** Verify checkout signatures using a constant-time comparison. */
export function verifyCheckoutTokenSignature(token: string, signature: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  const expected = Buffer.from(signCheckoutToken(token), "base64url");
  const actual = Buffer.from(signature, "base64url");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Internal cron authentication token; derived from the existing application key. */
export function createWebhookDispatcherToken() {
  return createHmac("sha256", encryptionKey())
    .update("upi-gateway:webhook-delivery-cron:v1")
    .digest("hex");
}
