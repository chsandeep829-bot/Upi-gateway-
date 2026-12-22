/**
 * Normalize only the documented RBL transaction-requery status labels.
 * This function deliberately does not verify a bank response or update an order.
 * Call it only after the provider response has been authenticated and parsed.
 */
export type RblRequeryStatus = "success" | "failure" | "in_progress" | "unknown";

export function normalizeRblRequeryStatus(value: unknown): RblRequeryStatus {
  if (typeof value !== "string") return "unknown";
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  switch (normalized) {
    case "success":
      return "success";
    case "failure":
    case "failed":
      return "failure";
    case "in_progress":
    case "inprogress":
    case "pending":
      return "in_progress";
    default:
      return "unknown";
  }
}

/**
 * Convert a normalized RBL requery result into a conservative internal state.
 * Unknown responses remain under review; only the caller's separately verified
 * bank response can authorize a transition to paid.
 */
export function paymentStateForRblRequery(status: RblRequeryStatus): "pending" | "failed" | "needs_review" {
  switch (status) {
    case "in_progress":
      return "pending";
    case "failure":
      return "failed";
    case "success":
    case "unknown":
    default:
      return "needs_review";
  }
}
