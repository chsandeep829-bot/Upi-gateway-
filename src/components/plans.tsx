"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { CheckCircle2, Crown, RefreshCw } from "lucide-react";

type BillingCycle = "monthly" | "yearly";
type Plan = { code: string; name: string; monthlyPrice: number | null; yearlyPrice: number | null; merchantProfiles: number | null; monthlyPaymentLinks: number | null; features: readonly string[] };
type PlanResponse = { plans: Plan[]; latestRequest: null | { planCode: string; billingCycle: BillingCycle; quotedPriceInr: number; status: string }; billingStatus: string };

async function planApi<T>(method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/plans", {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Plan request failed.");
  return data as T;
}

function formatPrice(value: number | null) {
  return value === null ? "Custom" : value === 0 ? "Free" : `₹${value.toLocaleString("en-IN")}`;
}

export default function Plans() {
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [data, setData] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    setLoading(true);
    try { setData(await planApi<PlanResponse>()); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load plans."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function requestPlan(planCode: string) {
    setBusy(planCode); setError(""); setNotice("");
    try {
      const result = await planApi<{ message: string }>("POST", { planCode, billingCycle: cycle });
      setNotice(result.message);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit request."); }
    finally { setBusy(""); }
  }

  return <section className="profile-page">
    <div className="eyebrow">UPI GATEWAY SUBSCRIPTIONS</div>
    <h1>Plans that grow with your business</h1>
    <p>Start free forever. Choose monthly or yearly billing when you need more workspace capacity.</p>
    <div className="auth-tabs" role="group" aria-label="Billing cycle">
      <button type="button" className={cycle === "monthly" ? "auth-tab active" : "auth-tab"} onClick={() => setCycle("monthly")}>Monthly</button>
      <button type="button" className={cycle === "yearly" ? "auth-tab active" : "auth-tab"} onClick={() => setCycle("yearly")}>Yearly · 2 months free</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
    {data?.latestRequest && <p className="hint">Latest request: {data.latestRequest.planCode.replace("_", " ")} · {data.latestRequest.billingCycle} · {data.latestRequest.status}. Your account remains on Free until a paid billing flow is configured and verified.</p>}
    {loading ? <p className="empty-state">Loading plans…</p> : <div className="home-shortcuts plan-grid">
      {data?.plans.map((plan) => {
        const price = cycle === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
        const isFree = plan.code === "free";
        const isEnterprise = plan.code === "enterprise";
        return <article className="home-shortcut plan-card" key={plan.code}>
          <span className="shortcut-icon"><Crown size={19}/></span>
          <strong>{plan.name}</strong>
          <div className="plan-price">{formatPrice(price)}{price !== null && price > 0 && <small> / {cycle === "yearly" ? "year" : "month"}</small>}</div>
          {isFree && <small>Free forever · no trial expiry</small>}
          {plan.features.map((feature) => <small className="plan-feature" key={feature}><CheckCircle2 size={14}/>{feature}</small>)}
          {!isFree && !isEnterprise && <button className="submit-button" type="button" disabled={!!busy || data?.latestRequest?.status === "pending"} onClick={() => void requestPlan(plan.code)}>{busy === plan.code ? "Submitting…" : "Request this plan"}</button>}
          {isEnterprise && <small>Contact the UPI Gateway team for a quote.</small>}
          {isFree && <small>Your Free plan stays active unless you choose and complete a paid upgrade.</small>}
        </article>;
      })}
    </div>}
    <p className="payment-link-safety">Important: paid-plan requests are review-only. No payment is collected, no paid access is activated, and no automatic renewal occurs in this release. UPI Gateway currently provides payment instructions and tools; merchant IDs and UPI IDs alone do not verify bank settlement or connect provider APIs.</p>
    <button type="button" className="refresh-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15}/> Refresh plans</button>
  </section>;
}
