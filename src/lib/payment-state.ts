export type PaymentStatus =
  | "created" | "pending" | "pending_verification" | "paid" | "expired" | "failed"
  | "needs_review" | "refund_initiated" | "refunded";

const transitions: Record<PaymentStatus, readonly PaymentStatus[]> = {
  created: ["pending", "failed", "expired"],
  pending: ["pending_verification", "paid", "failed", "expired", "needs_review"],
  pending_verification: ["paid", "failed", "expired", "needs_review"],
  paid: ["refund_initiated"],
  expired: ["needs_review"],
  failed: ["needs_review"],
  needs_review: ["paid", "failed", "expired", "refund_initiated"],
  refund_initiated: ["refunded", "needs_review"],
  refunded: []
};

export function canTransitionPaymentStatus(from: string, to: PaymentStatus): boolean {
  return Object.prototype.hasOwnProperty.call(transitions, from) &&
    transitions[from as PaymentStatus].includes(to);
}

export function statusForVerifiedSuccess(expiresAt: string | null | undefined, now = Date.now()): "paid" | "needs_review" {
  if (!expiresAt) return "needs_review";
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > now ? "paid" : "needs_review";
}
