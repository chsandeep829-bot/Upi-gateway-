export type BillingCycle = "monthly" | "yearly";
export type PlanCode = "free" | "starter" | "growth" | "business_pro" | "enterprise";

export const PLAN_CATALOG = [
  { code: "free", name: "Free", monthlyPrice: 0, yearlyPrice: 0, merchantProfiles: 1, monthlyPaymentLinks: 5, features: ["1 merchant profile", "5 payment links per month", "Basic transaction dashboard", "UPI QR and payment-link tools", "Free forever"] },
  { code: "starter", name: "Starter", monthlyPrice: 99, yearlyPrice: 990, merchantProfiles: 3, monthlyPaymentLinks: 100, features: ["Up to 3 merchant profiles", "100 payment links per month", "Custom QR branding", "Transaction export", "Basic analytics", "Priority email support"] },
  { code: "growth", name: "Growth", monthlyPrice: 299, yearlyPrice: 2990, merchantProfiles: 10, monthlyPaymentLinks: 1000, features: ["Up to 10 merchant profiles", "1,000 payment links per month", "Advanced analytics", "Custom checkout branding", "API tools where supported", "Team access", "Priority support"] },
  { code: "business_pro", name: "Business Pro", monthlyPrice: 699, yearlyPrice: 6990, merchantProfiles: 25, monthlyPaymentLinks: 5000, features: ["Up to 25 merchant profiles", "5,000 payment links per month", "Multiple team members", "Advanced reports and audit history", "Custom checkout experience", "Integration tools", "Priority support"] },
  { code: "enterprise", name: "Enterprise", monthlyPrice: null, yearlyPrice: null, merchantProfiles: null, monthlyPaymentLinks: null, features: ["Custom merchant limits", "Custom integrations", "Dedicated onboarding", "Custom reporting", "SLA options"] }
] as const;

export function getPlan(code: string) {
  return PLAN_CATALOG.find((plan) => plan.code === code);
}
