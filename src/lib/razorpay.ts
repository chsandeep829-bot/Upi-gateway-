import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export type RazorpayConfig = { keyId: string; keySecret: string };

export function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  // This first integration is deliberately test-mode only. Do not route live
  // customer funds to a platform account until the merchant/settlement model
  // and Razorpay approval have been confirmed.
  if (!keyId.startsWith("rzp_test_") || !keySecret) {
    throw new Error("RAZORPAY_TEST_CREDENTIALS_NOT_CONFIGURED");
  }
  return { keyId, keySecret };
}

function basicAuthorization(config: RazorpayConfig) {
  return "Basic " + Buffer.from(config.keyId + ":" + config.keySecret, "utf8").toString("base64");
}

export async function razorpayRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = getRazorpayConfig();
  const headers = new Headers(init.headers);
  headers.set("Authorization", basicAuthorization(config));
  headers.set("Content-Type", "application/json");
  const response = await fetch("https://api.razorpay.com/v1" + path, {
    ...init,
    headers,
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: { description?: string; reason?: string } };
  if (!response.ok) {
    const error = new Error(payload?.error?.description || payload?.error?.reason || "Razorpay API request failed.");
    Object.assign(error, { status: response.status });
    throw error;
  }
  return payload;
}

function safeHexEqual(expectedHex: string, actualHex: string) {
  if (!/^[a-f0-9]{64}$/i.test(actualHex) || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = getRazorpayConfig();
  const expected = createHmac("sha256", keySecret).update(orderId + "|" + paymentId, "utf8").digest("hex");
  return safeHexEqual(expected, signature);
}

export function verifyWebhookSignature(rawBody: string, signature: string) {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return safeHexEqual(expected, signature);
}

export async function fetchRazorpayPayment(paymentId: string) {
  return razorpayRequest<{
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
    captured: boolean;
    error_code?: string | null;
  }>("/payments/" + encodeURIComponent(paymentId), { method: "GET" });
}
