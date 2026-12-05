import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionPaymentStatus, statusForVerifiedSuccess } from "../src/lib/payment-state.ts";

test("paid orders cannot be downgraded or marked paid again", () => {
  assert.equal(canTransitionPaymentStatus("paid", "failed"), false);
  assert.equal(canTransitionPaymentStatus("paid", "pending"), false);
  assert.equal(canTransitionPaymentStatus("paid", "paid"), false);
  assert.equal(canTransitionPaymentStatus("paid", "refund_initiated"), true);
});

test("pending orders may move to review or expire", () => {
  assert.equal(canTransitionPaymentStatus("pending", "needs_review"), true);
  assert.equal(canTransitionPaymentStatus("pending", "expired"), true);
  assert.equal(canTransitionPaymentStatus("pending", "refunded"), false);
});

test("late or unknown-expiry success signals require review", () => {
  assert.equal(statusForVerifiedSuccess("2020-01-01T00:00:00.000Z", Date.now()), "needs_review");
  assert.equal(statusForVerifiedSuccess(null, Date.now()), "needs_review");
  assert.equal(statusForVerifiedSuccess("2099-01-01T00:00:00.000Z", Date.now()), "paid");
});
