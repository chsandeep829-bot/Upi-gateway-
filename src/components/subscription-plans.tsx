"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Check, CheckCircle2, Crown, RefreshCw, Sparkles, Zap } from "lucide-react";

type PlanCode = "free" | "starter" | "growth" | "business";
type BillingCycle = "monthly" | "yearly";
type Subscription = {
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  status: string;
  pendingPlanCode: PlanCode | null;
  pendingBillingCycle: BillingCycle | null;
  monthlyLinkLimit: number;
  monthlyLinksUsed: number;
};

const plans = [
  { code: "free" as const, name: "Free", monthly: 0, yearly: 0, limit: 10, description: "Get started with essential payment-link tools.", features: ["10 payment links per month", "UPI payment instructions", "Basic merchant dashboard", "1 merchant profile"], accent: "slate" },
  { code: "starter" as const, name: "Starter", monthly: 49, yearly: 490, limit: 25, description: "For individuals and small businesses getting started.", features: ["25 payment links per month", "Everything in Free", "Payment-link management"], accent: "blue" },
  { code: "growth" as const, name: "Growth", monthly: 199, yearly: 1990, limit: 100, description: "For growing businesses with regular payment activity.", features: ["100 payment links per month", "Everything in Starter", "API tools and audit history"], accent: "violet", popular: true },
  { code: "business" as const, name: "Business", monthly: 499, yearly: 4990, limit: 500, description: "Higher capacity for established businesses and teams.", features: ["500 payment links per month", "Everything in Growth", "Expanded audit history"], accent: "gold" }
];

async function requestApi<T>(method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/subscription", {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok && response.status !== 202) throw new Error(data.error || "Could not load subscription.");
  return data as T;
}

export default function SubscriptionPlans() {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const data = await requestApi<{ subscription: Subscription }>();
      setSubscription(data.subscription);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load plans.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  async function requestUpgrade(planCode: Exclude<PlanCode, "free">) {
    setBusy(planCode); setNotice(""); setError("");
    try {
      const result = await requestApi<{ message: string; requestedPlan: string; priceInr: number; checkoutUrl?: string }>("POST", { planCode, billingCycle: cycle });
      setNotice(result.message);
      if (result.checkoutUrl) { window.location.assign(result.checkoutUrl); return; }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request plan.");
    } finally { setBusy(""); }
  }

  const current = subscription?.planCode || "free";
  return <section className="premium-page" aria-label="Premium subscription plans">
    <div className="premium-heading">
      <div><span className="premium-kicker"><Sparkles size={14}/> PLANS THAT SCALE WITH YOU</span><h2>Choose your <span>Premium plan.</span></h2><p>Transparent INR pricing and clear monthly payment-link limits. Switch billing period to compare.</p></div>
      <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/>{loading ? "Refreshing" : "Refresh"}</button>
    </div>
    <div className="premium-current">
      <div><small>CURRENT SUBSCRIPTION</small><strong>{loading ? "Loading…" : subscription?.planName || "Free"}</strong><span>{subscription ? `${subscription.monthlyLinksUsed.toLocaleString("en-IN")} of ${subscription.monthlyLinkLimit.toLocaleString("en-IN")} payment links used this month` : "Your current plan and usage"}</span></div>
      <div className="premium-current-status"><i/> {subscription?.status || "—"}</div>
      {subscription?.pendingPlanCode && <p className="premium-pending">Upgrade request pending: {subscription.pendingPlanCode} ({subscription.pendingBillingCycle})</p>}
    </div>
    <div className="premium-controls"><div><span>Billing period</span><div className="premium-cycle"><button type="button" className={cycle==="monthly"?"selected":""} onClick={()=>setCycle("monthly")}>Monthly</button><button type="button" className={cycle==="yearly"?"selected":""} onClick={()=>setCycle("yearly")}>Yearly <b>2 months free</b></button></div></div><small>Prices in Indian Rupees (₹)</small></div>
    <div className="premium-grid">
      {plans.map(plan => {
        const price = cycle === "yearly" ? plan.yearly : plan.monthly;
        const isCurrent = current === plan.code;
        return <article key={plan.code} className={`premium-card premium-${plan.accent} ${plan.popular ? "is-popular" : ""}`}>
          {plan.popular && <div className="premium-popular"><Zap size={12}/> MOST POPULAR</div>}
          <div className="premium-card-top"><div><span className="premium-plan-icon">{plan.code==="business"?<Crown size={18}/>:plan.code==="growth"?<Zap size={18}/>:<Sparkles size={18}/>}</span><h3>{plan.name}</h3></div>{isCurrent&&<span className="premium-current-label">CURRENT PLAN</span>}</div>
          <p className="premium-description">{plan.description}</p>
          <div className="premium-price"><strong>₹{price.toLocaleString("en-IN")}</strong><span>/{cycle==="yearly"?"year":"month"}</span></div>
          {cycle==="yearly"&&plan.monthly>0&&<div className="premium-billing-note">₹{Math.round(price/12).toLocaleString("en-IN")} per month, billed yearly</div>}
          <div className="premium-limit"><strong>{plan.limit.toLocaleString("en-IN")}</strong><span>payment links / month</span></div>
          <ul>{plan.features.map(feature=><li key={feature}><Check size={15}/>{feature}</li>)}</ul>
          {plan.code==="free" ? <button className="premium-plan-button muted" disabled>Free plan</button> : <button className="premium-plan-button" disabled={loading||busy!==""||isCurrent} onClick={()=>void requestUpgrade(plan.code)}>{busy===plan.code?"Submitting…":isCurrent?"Current plan":"Pay with UPI"}</button>}
        </article>;
      })}
    </div>
    {notice&&<p role="status" className="tool-notice premium-message">{notice}</p>}
    {error&&<p role="alert" className="tool-error premium-message">{error}</p>}
    <div className="premium-footnote"><CheckCircle2 size={16}/><p><strong>Clear plan status.</strong> Premium checkout uses your configured UPI payment link. The selected plan activates after your Android Notification Forwarder reports an incoming notification matching the unique order reference and exact amount. This is notification-based server matching, not independent bank verification. Keep your notification source connected.</p></div>
  </section>;
}
