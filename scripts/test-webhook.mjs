import { createHmac, randomUUID } from "node:crypto";

const base = (process.env.GATEWAY_URL || "").replace(/\/$/, "");
const secret = process.env.PAYMENT_WEBHOOK_SECRET || "";
const providerCode = process.env.PAYMENT_PROVIDER_CODE || "";
const orderRef = process.env.TEST_ORDER_REF || "";
const merchantAccountId = process.env.TEST_MERCHANT_ACCOUNT_ID || "";
const amountMinor = Number(process.env.TEST_AMOUNT_MINOR || "");
if (!base || !secret || !providerCode || !orderRef || !merchantAccountId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
  console.error("Set GATEWAY_URL, PAYMENT_WEBHOOK_SECRET, PAYMENT_PROVIDER_CODE, TEST_ORDER_REF, TEST_AMOUNT_MINOR and TEST_MERCHANT_ACCOUNT_ID.");
  process.exit(1);
}
const payload = {
  eventId: process.env.TEST_EVENT_ID || `evt_manual_${randomUUID()}`,
  eventType: "payment.succeeded",
  orderRef,
  amountMinor,
  currency: "INR",
  transactionId: process.env.TEST_TRANSACTION_ID || `txn_manual_${randomUUID()}`,
  providerCode,
  merchantAccountId
};
const rawBody = JSON.stringify(payload);
const signature = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
const response = await fetch(`${base}/api/webhooks/payments`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Payment-Signature": `sha256=${signature}` },
  body: rawBody
});
const result = await response.json().catch(() => ({}));
console.log(JSON.stringify({ httpStatus: response.status, response: result, eventId: payload.eventId, orderRef: payload.orderRef }, null, 2));
if (!response.ok && response.status !== 200) process.exitCode = 1;
