import test from "node:test";
import assert from "node:assert/strict";
import { validatePublicWebhookUrl } from "../src/lib/webhook-url.ts";

test("accepts a public HTTPS webhook hostname", () => {
  assert.equal(validatePublicWebhookUrl("https://hooks.example.com/payments"), "https://hooks.example.com/payments");
});

test("requires HTTPS", () => {
  assert.throws(() => validatePublicWebhookUrl("http://hooks.example.com"), /HTTPS/);
});

test("rejects IP literal destinations", () => {
  for (const url of ["https://127.0.0.1/hook", "https://10.0.0.8/hook", "https://[::1]/hook", "https://169.254.169.254/latest"]) {
    assert.throws(() => validatePublicWebhookUrl(url), /public DNS hostname/);
  }
});

test("rejects internal and single-label hostnames", () => {
  for (const url of ["https://localhost/hook", "https://db.internal/hook", "https://service.local/hook", "https://metadata.google.internal/hook", "https://printer/hook"]) {
    assert.throws(() => validatePublicWebhookUrl(url), /public DNS hostname/);
  }
});

test("rejects credentials, fragments and non-standard ports", () => {
  assert.throws(() => validatePublicWebhookUrl("https://user:pass@example.com/hook"), /credentials/);
  assert.throws(() => validatePublicWebhookUrl("https://example.com/hook#secret"), /fragment/);
  assert.throws(() => validatePublicWebhookUrl("https://example.com:8443/hook"), /port/);
});

test("rejects oversized and malformed values", () => {
  assert.throws(() => validatePublicWebhookUrl("x".repeat(2049)), /too long/);
  assert.throws(() => validatePublicWebhookUrl("not a url"), /valid webhook URL/);
});
