import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRblRequeryStatus, paymentStateForRblRequery } from "../src/lib/providers/rbl/status.ts";

test("normalizes documented RBL requery states", () => {
  assert.equal(normalizeRblRequeryStatus("Success"), "success");
  assert.equal(normalizeRblRequeryStatus("Failure"), "failure");
  assert.equal(normalizeRblRequeryStatus("In Progress"), "in_progress");
});

test("normalizes common spelling variants conservatively", () => {
  assert.equal(normalizeRblRequeryStatus("in-progress"), "in_progress");
  assert.equal(normalizeRblRequeryStatus("pending"), "in_progress");
  assert.equal(normalizeRblRequeryStatus("failed"), "failure");
  assert.equal(normalizeRblRequeryStatus(""), "unknown");
  assert.equal(normalizeRblRequeryStatus(null), "unknown");
  assert.equal(normalizeRblRequeryStatus("completed"), "unknown");
});

test("RBL success is never automatically promoted to paid", () => {
  assert.equal(paymentStateForRblRequery("success"), "needs_review");
  assert.equal(paymentStateForRblRequery("in_progress"), "pending");
  assert.equal(paymentStateForRblRequery("failure"), "failed");
  assert.equal(paymentStateForRblRequery("unknown"), "needs_review");
});
