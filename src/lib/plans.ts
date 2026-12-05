export const SUBSCRIPTION_PLANS = {
  free: { name: "Free", monthlyPrice: 0, yearlyPrice: 0, monthlyLinkLimit: 5, description: "Free forever", features: ["5 payment links each month", "UPI payment instructions", "Basic dashboard", "1 merchant profile"] },
  starter: { name: "Starter", monthlyPrice: 99, yearlyPrice: 990, monthlyLinkLimit: 25, description: "For individuals and small shops", features: ["All Free features", "Higher monthly payment-link allowance", "Payment-link management"] },
  growth: { name: "Growth", monthlyPrice: 299, yearlyPrice: 2990, monthlyLinkLimit: 100, description: "For growing businesses", features: ["All Starter features", "Higher monthly payment-link allowance", "API tools and audit history"] },
  business: { name: "Business", monthlyPrice: 699, yearlyPrice: 6990, monthlyLinkLimit: 500, description: "For higher-volume teams", features: ["All Growth features", "Highest monthly payment-link allowance", "Expanded audit history"] }
} as const;

export type PlanCode = keyof typeof SUBSCRIPTION_PLANS;
export type BillingCycle = "monthly" | "yearly";

export function getPlanLimit(planCode: string): number {
  return planCode in SUBSCRIPTION_PLANS
    ? SUBSCRIPTION_PLANS[planCode as PlanCode].monthlyLinkLimit
    : SUBSCRIPTION_PLANS.free.monthlyLinkLimit;
}
