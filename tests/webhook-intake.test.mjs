import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { handlePaymentWebhook } from "../src/lib/webhook-intake.ts";

const secret = "test-only-webhook-secret";
const payload = {
  eventId: "evt_test_000001", eventType: "payment.succeeded", orderRef: "MBG-ABC12345",
  amountMinor: 12500, currency: "INR", transactionId: "txn_test_001",
  providerCode: "test_provider", merchantAccountId: "acct_test_001"
};

function signedRequest(body = payload, key = secret, signatureOverride) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const signature = signatureOverride ?? `sha256=${createHmac("sha256", key).update(raw, "utf8").digest("hex")}`;
  return new Request("https://gateway.example/api/webhooks/payments", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Payment-Signature": signature }, body: raw
  });
}

function mockDb({ duplicate = false, order = {} } = {}) {
  const inserted = [];
  const calls = [];
  const defaultOrder = { id: "order-1", merchant_uid: "merchant-1", amount_minor: 12500, currency: "INR",
    provider_code: "test_provider", provider_account_id: "acct_test_001", status: "pending", ...order };
  const executor = {
    async execute({ sql, args = [] }) {
      calls.push({ sql, args });
      if (sql.includes("SELECT event_id FROM webhook_events")) return { rows: duplicate ? [{ event_id: args[0] }] : [] };
      if (sql.includes("SELECT o.id, o.merchant_uid")) return { rows: order === null ? [] : [defaultOrder] };
      if (sql.includes("INSERT OR IGNORE INTO webhook_events")) { inserted.push(args); return { rows: [], rowsAffected: duplicate ? 0 : 1 }; }
      return { rows: [], rowsAffected: 1 };
    }
  };
  return { ...executor, inserted, calls, async transaction() {
    return { ...executor, async commit() {}, async rollback() {} };
  }};
}

async function invoke({ request = signedRequest(), db = mockDb(), config = {} } = {}) {
  return handlePaymentWebhook(request, { secret, providerCode: "test_provider", db, ...config });
}

test("valid payment.succeeded is accepted for review and never paid", async () => {
  const db = mockDb();
  const response = await invoke({ db });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { accepted: true, paid: false, status: "needs_review", eventId: payload.eventId, orderRef: payload.orderRef });
  assert.ok(db.calls.some(call => call.sql.includes("reconciliation_status='needs_review'")));
  assert.ok(db.calls.some(call => call.sql.includes("INSERT INTO audit_events")));
  assert.ok(db.calls.some(call => call.sql.includes("INSERT OR IGNORE INTO webhook_deliveries") && call.sql.includes("enabled = 1")), "enabled merchant destinations receive a durable queue record");
});

test("missing server configuration returns 503", async () => {
  const response = await invoke({ config: { secret: "", providerCode: "" } });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Webhook configuration absent" });
});

test("missing signature returns 401", async () => {
  const raw = JSON.stringify(payload);
  const request = new Request("https://gateway.example/api/webhooks/payments", { method: "POST", body: raw });
  const response = await invoke({ request });
  assert.equal(response.status, 401);
});

test("invalid signature returns 401", async () => {
  const response = await invoke({ request: signedRequest(payload, secret, "sha256=" + "0".repeat(64)) });
  assert.equal(response.status, 401);
});

test("provider mismatch returns 403", async () => {
  const response = await invoke({ request: signedRequest({ ...payload, providerCode: "other_provider" }) });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Provider mismatch" });
});

test("unknown order returns 404", async () => {
  const db = mockDb();
  db.execute = async ({ sql }) => sql.includes("SELECT event_id FROM webhook_events") ? { rows: [] } : { rows: [] };
  db.transaction = async () => { throw new Error("transaction must not be opened"); };
  const response = await invoke({ db });
  assert.equal(response.status, 404);
});

test("merchant account mismatch returns 403", async () => {
  const response = await invoke({ request: signedRequest({ ...payload, merchantAccountId: "other_account" }) });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Merchant account mismatch" });
});

test("wrong amount or currency returns 409", async () => {
  const response = await invoke({ request: signedRequest({ ...payload, amountMinor: 12501 }) });
  assert.equal(response.status, 409);
  const currencyResponse = await invoke({ request: signedRequest({ ...payload, currency: "USD" }) });
  assert.equal(currencyResponse.status, 409, "currency mismatch is a conflict");
});

test("duplicate event replay returns 200 and does not open a write transaction", async () => {
  const db = mockDb({ duplicate: true });
  db.transaction = async () => { throw new Error("duplicate must not open transaction"); };
  const response = await invoke({ db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { accepted: true, duplicate: true, paid: false });
});

test("payment.failed is recorded but does not change an order to paid", async () => {
  const db = mockDb();
  const response = await invoke({ request: signedRequest({ ...payload, eventId: "evt_test_failed_1", eventType: "payment.failed" }), db });
  assert.equal(response.status, 202);
  assert.equal((await response.json()).paid, false);
  assert.equal(db.calls.some(call => call.sql.includes("reconciliation_status='needs_review'")), false);
});
