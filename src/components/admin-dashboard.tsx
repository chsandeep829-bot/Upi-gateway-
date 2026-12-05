"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { RefreshCw, ShieldCheck, Users, Link2, CheckCircle2, Crown } from "lucide-react";

type AdminData = {
  metrics: { totalUsers: number; totalPaymentLinks: number; paidOrders: number };
  users: { uid: string; businessName: string; email: string; createdAt: string; plan: string; paymentLinks: number }[];
};

const planOptions = [
  { value: "free", label: "Free" },
  { value: "starter", label: "Starter" },
  { value: "growth", label: "Growth" },
  { value: "business", label: "Business · Premium" }
];

export default function AdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [grantingUid, setGrantingUid] = useState("");
  const [selectedPlans, setSelectedPlans] = useState<Record<string, string>>({});

  async function getToken() {
    const user = auth?.currentUser;
    if (!user) throw new Error("Please sign in again.");
    return user.getIdToken();
  }

  async function refresh() {
    setLoading(true); setError("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/dashboard", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load admin data.");
      setData(payload as AdminData);
      setSelectedPlans(current => {
        const next = { ...current };
        for (const user of (payload as AdminData).users) if (!next[user.uid]) next[user.uid] = user.plan || "free";
        return next;
      });
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load admin dashboard."); }
    finally { setLoading(false); }
  }

  async function grantPlan(uid: string) {
    const planCode = selectedPlans[uid] || "free";
    setGrantingUid(uid); setError(""); setNotice("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ uid, planCode, billingCycle: "monthly" })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not grant plan.");
      setNotice(`Updated ${uid} to ${planCode === "business" ? "Business Premium" : planCode}.`);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not grant plan."); }
    finally { setGrantingUid(""); }
  }

  useEffect(() => { void refresh(); }, []);

  return <section className="admin-dashboard">
    <div className="welcome-row">
      <div><div className="eyebrow">ADMIN CONTROL CENTER</div><h1>Platform overview</h1><p>Manage accounts and subscription access.</p></div>
      <span className="status"><i /> Admin · Premium</span>
    </div>
    <div className="home-hero" style={{marginBottom:20}}>
      <div className="home-hero-copy"><span className="home-kicker"><ShieldCheck size={14}/> OWNER ACCESS</span><h2>Platform<br/><span>command center.</span></h2><p>Your owner account receives Business Premium access with a 1,000,000-link monthly allowance. You can grant or revoke plans for registered users.</p></div>
    </div>
    <div className="snapshot-metrics">
      <article className="snapshot-metric"><span><Users size={17}/> Registered users</span><strong>{loading ? "—" : data?.metrics.totalUsers ?? 0}</strong><small>Merchant accounts</small></article>
      <article className="snapshot-metric"><span><Link2 size={17}/> Payment links</span><strong>{loading ? "—" : data?.metrics.totalPaymentLinks ?? 0}</strong><small>All accounts</small></article>
      <article className="snapshot-metric"><span><CheckCircle2 size={17}/> Paid orders</span><strong>{loading ? "—" : data?.metrics.paidOrders ?? 0}</strong><small>Recorded paid status</small></article>
    </div>
    <div className="snapshot-activity" style={{marginTop:18}}>
      <div className="snapshot-activity-heading"><strong>Users & plan access</strong><button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {notice && <p className="tool-notice" role="status">{notice}</p>}
      {loading ? <p className="empty-state">Loading accounts…</p> : !data?.users.length ? <p className="empty-state">No user accounts yet.</p> : <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:760}}><thead><tr><th style={{textAlign:"left",padding:10}}>Business / UID</th><th style={{textAlign:"left",padding:10}}>Email</th><th style={{textAlign:"left",padding:10}}>Current plan</th><th style={{textAlign:"right",padding:10}}>Links</th><th style={{textAlign:"left",padding:10}}>Grant / revoke</th></tr></thead><tbody>{data.users.map(user=><tr key={user.uid} style={{borderTop:"1px solid #24344d"}}><td style={{padding:10}}><strong>{user.businessName}</strong><small style={{display:"block",opacity:.65,marginTop:4}}>{user.uid}</small></td><td style={{padding:10}}>{user.email}</td><td style={{padding:10,textTransform:"capitalize"}}>{user.plan}</td><td style={{padding:10,textAlign:"right"}}>{user.paymentLinks}</td><td style={{padding:10}}><div style={{display:"flex",gap:6,minWidth:210}}><select aria-label={`Plan for ${user.email}`} value={selectedPlans[user.uid] || user.plan} onChange={event=>setSelectedPlans(current=>({...current,[user.uid]:event.target.value}))} style={{minWidth:110,padding:7,borderRadius:8}}>{planOptions.map(plan=><option key={plan.value} value={plan.value}>{plan.label}</option>)}</select><button type="button" className="refresh-button" disabled={grantingUid===user.uid} onClick={()=>void grantPlan(user.uid)}>{grantingUid===user.uid?"Saving…":<><Crown size={13}/> Apply</>}</button></div></td></tr>)}</tbody></table></div>}
    </div>
    <p className="snapshot-disclaimer">Selecting Free revokes paid access. Business Premium currently provides the highest payment-link allowance; paid tiers differ by quota in this release. This admin action grants software access only and does not collect subscription fees or verify customer payments.</p>
  </section>;
}
