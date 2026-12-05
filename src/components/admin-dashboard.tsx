"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { RefreshCw, ShieldCheck, Users, Link2, CheckCircle2 } from "lucide-react";

type AdminData = {
  metrics: { totalUsers: number; totalPaymentLinks: number; paidOrders: number };
  users: { uid: string; businessName: string; email: string; createdAt: string; plan: string; paymentLinks: number }[];
};

export default function AdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true); setError("");
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const response = await fetch("/api/admin/dashboard", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load admin data.");
      setData(payload as AdminData);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load admin dashboard."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, []);

  return <section className="admin-dashboard">
    <div className="welcome-row">
      <div><div className="eyebrow">ADMIN CONTROL CENTER</div><h1>Platform overview</h1><p>Manage and monitor UPI Gateway accounts.</p></div>
      <span className="status"><i /> Admin · Premium</span>
    </div>
    <div className="home-hero" style={{marginBottom:20}}>
      <div className="home-hero-copy"><span className="home-kicker"><ShieldCheck size={14}/> OWNER ACCESS</span><h2>Platform<br/><span>command center.</span></h2><p>Administrator account has Premium workspace access with no monthly payment-link quota.</p></div>
    </div>
    <div className="snapshot-metrics">
      <article className="snapshot-metric"><span><Users size={17}/> Registered users</span><strong>{loading ? "—" : data?.metrics.totalUsers ?? 0}</strong><small>Merchant accounts</small></article>
      <article className="snapshot-metric"><span><Link2 size={17}/> Payment links</span><strong>{loading ? "—" : data?.metrics.totalPaymentLinks ?? 0}</strong><small>All accounts</small></article>
      <article className="snapshot-metric"><span><CheckCircle2 size={17}/> Paid orders</span><strong>{loading ? "—" : data?.metrics.paidOrders ?? 0}</strong><small>Recorded paid status</small></article>
    </div>
    <div className="snapshot-activity" style={{marginTop:18}}>
      <div className="snapshot-activity-heading"><strong>Recent user accounts</strong><button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {loading ? <p className="empty-state">Loading accounts…</p> : !data?.users.length ? <p className="empty-state">No user accounts yet.</p> : <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:560}}><thead><tr><th style={{textAlign:"left",padding:10}}>Business</th><th style={{textAlign:"left",padding:10}}>Email</th><th style={{textAlign:"left",padding:10}}>Plan</th><th style={{textAlign:"right",padding:10}}>Links</th></tr></thead><tbody>{data.users.map(user=><tr key={user.uid} style={{borderTop:"1px solid #24344d"}}><td style={{padding:10}}>{user.businessName}</td><td style={{padding:10}}>{user.email}</td><td style={{padding:10,textTransform:"capitalize"}}>{user.plan}</td><td style={{padding:10,textAlign:"right"}}>{user.paymentLinks}</td></tr>)}</tbody></table></div>}
    </div>
    <p className="snapshot-disclaimer">User records are visible to the owner admin only. Payment-link and paid-order counts reflect database status, not independent bank settlement reports.</p>
  </section>;
}
