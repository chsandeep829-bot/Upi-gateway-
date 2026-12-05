import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const BASE_URL = "https://mivopay.shop";

function apiKey() {
  const value = process.env.MIVOPAY_API_KEY?.trim();
  if (!value) throw new Error("MIVOPAY_API_KEY is not configured.");
  return value;
}

export function mivopayWebhookSecret() {
  const value = process.env.MIVOPAY_WEBHOOK_SECRET;
  if (!value) throw new Error("MIVOPAY_WEBHOOK_SECRET is not configured.");
  return value;
}

async function readJson(response: Response) {
  const text = await response.text();
  let data: Record<string, unknown>;
  try { data = JSON.parse(text) as Record<string, unknown>; }
  catch { throw new Error("MivoPay returned an invalid response."); }
  if (!response.ok) {
    const message = typeof data.error === "string" ? data.error : `MivoPay request failed (HTTP ${response.status}).`;
    throw new Error(message.slice(0, 240));
  }
  return data;
}

export type MivoPayOrder = {
  order_id: string;
  status: string;
  amount_minor: number;
  pay_url?: string;
  qr_url?: string;
  check_url?: string;
  expires_at?: number;
  raw: Record<string, unknown>;
};

function rupeesToPaise(value: unknown) {
  const amount = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(amount) || amount < 1 || amount > 1000000) throw new Error("MivoPay returned an invalid payment amount.");
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise)) throw new Error("MivoPay returned an invalid payment amount.");
  return paise;
}

export async function createMivoPayOrder(input: {
  amountMinor: number;
  merchantRef: string;
  callbackUrl: string;
  redirectUrl: string;
  customerName?: string;
  note?: string;
}): Promise<MivoPayOrder> {
  const response = await fetch(`${BASE_URL}/api/order.php`, {
    method: "POST",
    headers: { "X-API-Key": apiKey(), "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: Number((input.amountMinor / 100).toFixed(2)),
      order_id: input.merchantRef,
      callback_url: input.callbackUrl,
      redirect_url: input.redirectUrl,
      customer_name: input.customerName || "",
      note: input.note || "UPI payment"
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  const data = await readJson(response);
  if (data.ok !== true || typeof data.order_id !== "string" || typeof data.pay_url !== "string") {
    throw new Error("MivoPay did not return a usable payment order.");
  }
  const payUrl = new URL(data.pay_url);
  if (payUrl.protocol !== "https:" || payUrl.hostname !== "mivopay.shop") {
    throw new Error("MivoPay returned an unexpected checkout URL.");
  }
  const qrUrl = typeof data.qr_url === "string" ? new URL(data.qr_url) : null;
  if (qrUrl && (qrUrl.protocol !== "https:" || !["mivopay.shop", "api.qrserver.com"].includes(qrUrl.hostname))) {
    throw new Error("MivoPay returned an unexpected QR URL.");
  }
  const amount = data.exact_amount ?? data.amount;
  return {
    order_id: data.order_id,
    status: typeof data.status === "string" ? data.status : "pending",
    amount_minor: rupeesToPaise(amount),
    pay_url: payUrl.toString(),
    qr_url: qrUrl?.toString(),
    check_url: typeof data.check_url === "string" ? data.check_url : undefined,
    expires_at: typeof data.expires_at === "number" ? data.expires_at : undefined,
    raw: data
  };
}

export async function getMivoPayOrder(orderId: string) {
  const url = new URL(`${BASE_URL}/api/order.php`);
  url.searchParams.set("order_id", orderId);
  const response = await fetch(url, {
    headers: { "X-API-Key": apiKey(), "Accept": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12000)
  });
  return readJson(response);
}

export function verifyMivoPaySignature(rawBody: string, signature: string) {
  const secret = mivopayWebhookSecret();
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  if (!/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function amountToPaise(value: unknown) {
  return rupeesToPaise(value);
}
