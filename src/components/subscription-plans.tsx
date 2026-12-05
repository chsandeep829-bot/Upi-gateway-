"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { CheckCircle2, RefreshCw } from "lucide-react";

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
  { code: "free" as const, name: "Free", monthly: 0, yearly: 0, limit: 5, description: "Free forever", features: ["5 payment links each month", "UPI payment instructions", "Basic dashboard", "1 merchant profile"] },
  { code: "starter" as const, name: "Starter", monthly: 99, yearly: 990, limit: 25, description: "For individuals and small shops", features: ["25 payment links each month", "Custom QR branding when QR is selected", "Transaction export", "Basic analytics"] },
  { code: "growth" as const, name: "Growth", monthly: 299, yearly: 2990, limit: 100, description: "For growing businesses", features: ["100 payment links each month", "Advanced analytics", "Custom checkout branding", "API access and payment-link management"] },
  { code: "business" as const, name: "Business", monthly: 699, yearly: 6990, limit: 500, description: "For higher-volume teams", features: ["500 payment links each month", "Advanced reports and audit history", "Team-ready workspace", "Priority support"] }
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
      const result = await requestApi<{ message: string; requestedPlan: string; priceInr: number }>("POST", { planCode, billingCycle: cycle });
      setNotice(result.message);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request plan.");
    } finally { setBusy(""); }
  }

  return <section className="free-plan-overview" aria-label="Subscription plans">
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><div className="eyebrow">PLANS & BILLING</div><h2>Choose your plan</h2><p>Free forever. Paid tiers currently differ by monthly payment-link allowance.</p></div>
      <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/> Refresh</button>
    </div>
    {subscription && <p style={{fontSize:13,color:"#64748b"}}>Current plan: <strong>{subscription.planName}</strong> · {subscription.monthlyLinksUsed}/{subscription.monthlyLinkLimit} payment links used this month{subscription.pendingPlanCode ? ` · Upgrade request pending: ${subscription.pendingPlanCode} (${subscription.pendingBillingCycle})` : ""}</p>}
    <div style={{display:"flex",alignItems:"center",gap:8,margin:"16px 0"}}>
      <button type="button" onClick={() => setCycle("monthly")} aria-pressed={cycle==="monthly"} className={cycle==="monthly"?"submit-button":"refresh-button"} style={{width:"auto",padding:"9px 14px"}}>Monthly</button>
      <button type="button" onClick={() => setCycle("yearly")} aria-pressed={cycle==="yearly"} className={cycle==="yearly"?"submit-button":"refresh-button"} style={{width:"auto",padding:"9px 14px"}}>Yearly · Save</button>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12}}>
      {plans.map(plan => {
        const price = cycle === "yearly" ? plan.yearly : plan.monthly;
        const current = subscription?.planCode === plan.code;
        return <article key={plan.code} style={{border:"1px solid #dbe3ef",borderRadius:14,padding:16,background:"#fff",color:"#0f172a"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><strong>{plan.name}</strong>{current&&<span style={{fontSize:10,fontWeight:800,color:"#2563eb"}}>CURRENT</span>}</div>
          <div style={{fontSize:28,fontWeight:850,marginTop:10}}>₹{price.toLocaleString("en-IN")}<small style={{fontSize:11,fontWeight:500,color:"#64748b"}}>/{cycle==="yearly"?"year":"month"}</small></div>
          <p style={{fontSize:11,color:"#64748b",minHeight:30}}>{plan.description}</p>
          <div style={{fontSize:12,fontWeight:700,marginBottom:10}}>{plan.limit} payment links/month</div>
          <ul style={{listStyle:"none",padding:0,margin:"0 0 16px",display:"grid",gap:8}}>{plan.features.map(feature=><li key={feature} style={{display:"flex",gap:7,fontSize:11,color:"#475569"}}><CheckCircle2 size={14} color="#2563eb"/>{feature}</li>)}</ul>
          {plan.code==="free" ? <button type="button" className="refresh-button" disabled style={{width:"100%",justifyContent:"center"}}>Free forever</button> : <button type="button" className="submit-button" disabled={loading||busy!==""||current} onClick={() => void requestUpgrade(plan.code)} style={{width:"100%"}}>{busy===plan.code?"Saving…":current?"Current plan": "Request upgrade"}</button>}
        </article>;
      })}
    </div>
    {notice&&<p role="status" className="tool-notice">{notice}</p>}
    {error&&<p role="alert" className="tool-error">{error}</p>}
    <small style={{display:"block",marginTop:14,color:"#64748b",fontSize:10,lineHeight:1.5}}>Paid plan requests are recorded but do not activate paid features until an authorized subscription payment is confirmed. UPI payment collection and settlement verification are separate from these software plans.</small>
  </section>;
}
