"use client";

import { useEffect, useMemo, useState } from "react";
import AdminContributions from "@/components/admin-contributions";
import { auth } from "@/lib/firebase";
import {
  Activity, ArrowDownUp, CheckCircle2, Crown, Filter, Link2, RefreshCw,
  Search, ShieldCheck, Users, X
} from "lucide-react";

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

const planLabel = (value: string) => planOptions.find(plan => plan.value === value)?.label || value || "Free";

export default function AdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [grantingUid, setGrantingUid] = useState("");
  const [selectedPlans, setSelectedPlans] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [sortByLinks, setSortByLinks] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");

  async function getToken() {
    const user = auth?.currentUser;
    if (!user) throw new Error("Please sign in again.");
    return user.getIdToken();
  }

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/dashboard", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load admin data.");
      const nextData = payload as AdminData;
      setData(nextData);
      setLastUpdated(new Date().toLocaleTimeString());
      setSelectedPlans(current => {
        const next = { ...current };
        for (const user of nextData.users) if (!next[user.uid]) next[user.uid] = user.plan || "free";
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function grantPlan(uid: string) {
    const planCode = selectedPlans[uid] || "free";
    setGrantingUid(uid);
    setError("");
    setNotice("");
    try {
      const token = await getToken();
      const response = await fetch("/api/admin/subscriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ uid, planCode, billingCycle: "monthly" })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not update plan.");
      setNotice(`Plan updated for ${data?.users.find(user => user.uid === uid)?.email || uid}: ${planLabel(planCode)}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update plan.");
    } finally {
      setGrantingUid("");
    }
  }

  useEffect(() => { void refresh(); }, []);

  const users = data?.users || [];
  const filteredUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return users
      .filter(user => planFilter === "all" || (user.plan || "free").toLowerCase() === planFilter)
      .filter(user => !needle || [user.businessName, user.email, user.uid].some(value => (value || "").toLowerCase().includes(needle)))
      .sort((a, b) => sortByLinks ? b.paymentLinks - a.paymentLinks : (a.businessName || a.email).localeCompare(b.businessName || b.email));
  }, [users, query, planFilter, sortByLinks]);

  const premiumUsers = users.filter(user => user.plan && user.plan !== "free").length;
  const totalLinks = data?.metrics.totalPaymentLinks ?? users.reduce((sum, user) => sum + (user.paymentLinks || 0), 0);

  return (
    <section className="admin-dashboard" aria-label="Admin dashboard">
      <style>{`
        .admin-dashboard{--admin-line:#293a55;--admin-muted:#91a3bf;color:#edf3ff}
        .admin-hero{position:relative;display:flex;align-items:center;justify-content:space-between;gap:22px;overflow:hidden;margin:24px 0 20px;padding:clamp(22px,4vw,34px);border:1px solid #35527c;border-radius:22px;background:radial-gradient(circle at 85% 20%,#3c5da544,transparent 34%),linear-gradient(120deg,#172d4d,#121d34 65%,#211b42);box-shadow:0 20px 55px #0003}
        .admin-hero:after{content:"";position:absolute;width:210px;height:210px;right:9%;top:-130px;border-radius:50%;border:1px solid #9bbcff22;box-shadow:0 0 0 24px #9bbcff08,0 0 0 48px #9bbcff06;pointer-events:none}
        .admin-hero-copy{position:relative;z-index:1;max-width:610px}.admin-hero h2{font:700 clamp(25px,4vw,36px)/1.12 'Space Grotesk',sans-serif;letter-spacing:-1px;margin:13px 0 9px}.admin-hero p{color:#a9bad5;font-size:13px;line-height:1.75;margin:0}
        .admin-owner-pill{display:inline-flex;align-items:center;gap:8px;white-space:nowrap;padding:11px 14px;border:1px solid #5277aa;border-radius:12px;background:#ffffff0b;color:#c9dcff;font-size:12px;font-weight:700}
        .admin-kicker{display:flex;align-items:center;gap:8px;color:#9fc3ff;font-size:10px;font-weight:800;letter-spacing:1.6px}
        .admin-stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:0 0 20px}
        .admin-stat{position:relative;overflow:hidden;padding:19px;border:1px solid var(--admin-line);border-radius:16px;background:linear-gradient(145deg,#151f33,#0e1728);box-shadow:0 12px 30px #0002}
        .admin-stat-top{display:flex;align-items:center;justify-content:space-between;color:#aabbd4;font-size:12px;font-weight:600}.admin-stat-icon{display:grid;place-items:center;width:34px;height:34px;border:1px solid #5274a644;border-radius:10px;background:#31558a33;color:#9fc4ff}
        .admin-stat strong{display:block;margin-top:15px;font:700 30px 'Space Grotesk',sans-serif;letter-spacing:-1px}.admin-stat small{display:block;margin-top:4px;color:var(--admin-muted);font-size:11px}
        .admin-panel{padding:20px;border:1px solid var(--admin-line);border-radius:18px;background:linear-gradient(145deg,#141e31ed,#0e1728ed);box-shadow:0 18px 48px #0002}
        .admin-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:15px;margin-bottom:17px}.admin-panel-head h2{font:600 20px 'Space Grotesk',sans-serif;margin:0 0 5px}.admin-panel-head p{margin:0;color:var(--admin-muted);font-size:12px;line-height:1.6}
        .admin-panel-meta{color:#8295b3;font-size:10px;margin-top:7px}
        .admin-toolbar{display:grid;grid-template-columns:minmax(180px,1fr) 190px auto;gap:9px;margin-bottom:15px}
        .admin-search{position:relative}.admin-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#8498b8}.admin-search input,.admin-toolbar select{width:100%;height:42px;border:1px solid #34435e;border-radius:10px;background:#0a1221;color:#eaf1ff;font:inherit;font-size:12px;outline:none}.admin-search input{padding:0 36px 0 36px}.admin-toolbar select{padding:0 11px}
        .admin-search input:focus,.admin-toolbar select:focus{border-color:#659cff;box-shadow:0 0 0 3px #4d8dff20}
        .admin-control-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 13px;border:1px solid #3b5275;border-radius:10px;background:#172943;color:#dce9ff;font-size:12px;font-weight:700;white-space:nowrap}
        .admin-control-button:disabled{opacity:.55;cursor:wait}.admin-clear{background:transparent;color:#aebdd3}
        .admin-table-wrap{overflow-x:auto;border:1px solid #263750;border-radius:12px}
        .admin-table{width:100%;min-width:790px;border-collapse:collapse;font-size:12px}.admin-table th{padding:13px 14px;background:#111d31;color:#91a8c8;text-align:left;font-size:10px;letter-spacing:.8px;text-transform:uppercase;font-weight:700;white-space:nowrap}.admin-table td{padding:13px 14px;border-top:1px solid #223149;vertical-align:middle}.admin-table tbody tr{transition:background .15s}.admin-table tbody tr:hover{background:#ffffff06}
        .admin-user-name{display:block;color:#edf3ff;font-weight:700}.admin-user-id{display:block;max-width:220px;margin-top:5px;color:#788da9;font:10px ui-monospace,monospace;overflow:hidden;text-overflow:ellipsis}
        .admin-email{color:#c0cde0;overflow-wrap:anywhere}.admin-plan-chip{display:inline-flex;padding:5px 9px;border:1px solid #3d5272;border-radius:99px;background:#1b2b44;color:#c4d9ff;font-size:10px;font-weight:700}.admin-plan-chip.free{border-color:#435064;background:#202a39;color:#b6c1d0}.admin-plan-chip.business{border-color:#806b3c;background:#342b1b;color:#f3d18a}
        .admin-plan-editor{display:flex;align-items:center;gap:7px;min-width:220px}.admin-plan-editor select{min-width:125px;flex:1;height:35px;padding:0 8px;border:1px solid #34435e;border-radius:8px;background:#0a1221;color:#eaf1ff;font-size:11px}
        .admin-apply{height:35px;padding:0 10px;border:1px solid #496ba0;border-radius:8px;background:linear-gradient(100deg,#315f9f,#5847a2);color:#fff;font-size:11px;font-weight:700}
        .admin-apply:disabled{opacity:.55;cursor:wait}.admin-empty{padding:35px 15px;text-align:center;color:#91a3bf;font-size:12px}.admin-empty svg{display:block;margin:0 auto 10px;color:#7d9ac4}
        .admin-results{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;color:#8295b3;font-size:11px}
        .admin-alert{margin:0 0 13px;padding:11px 13px;border-radius:10px;font-size:12px;line-height:1.6}.admin-alert.error{border:1px solid #733e50;background:#351e2a;color:#ffb9c6}.admin-alert.success{border:1px solid #28664e;background:#17342e;color:#a2e8c5}
        .admin-footnote{margin:13px 2px 0;color:#8295b3;font-size:11px;line-height:1.7}
        @media(max-width:760px){.admin-hero{align-items:flex-start;flex-direction:column}.admin-owner-pill{align-self:flex-start}.admin-stat-grid{gap:9px}.admin-stat{padding:14px}.admin-stat strong{font-size:25px}.admin-toolbar{grid-template-columns:1fr 1fr}.admin-search{grid-column:1/-1}.admin-toolbar .admin-control-button{grid-column:1/-1}}
        @media(max-width:460px){.admin-stat-grid{grid-template-columns:1fr}.admin-stat{display:grid;grid-template-columns:1fr auto;align-items:center}.admin-stat strong{grid-column:1;margin-top:9px}.admin-stat small{grid-column:1}.admin-stat-icon{grid-column:2;grid-row:1/4}.admin-panel{padding:14px}.admin-panel-head{align-items:flex-start}.admin-panel-head h2{font-size:18px}}
      `}</style>

      <div className="welcome-row">
        <div><div className="eyebrow">ADMIN CONTROL CENTER</div><h1>Platform overview</h1><p>Monitor platform activity and manage merchant subscription access.</p></div>
        <span className="status"><i /> Admin · Owner</span>
      </div>

      <div className="admin-hero">
        <div className="admin-hero-copy">
          <span className="admin-kicker"><ShieldCheck size={14}/> PRIVATE OWNER WORKSPACE</span>
          <h2>Your platform, at a glance.</h2>
          <p>Review registered merchant accounts, track platform-wide activity and manage plan access from one focused control center.</p>
        </div>
        <span className="admin-owner-pill"><Crown size={16}/> Owner privileges active</span>
      </div>

      <div className="admin-stat-grid">
        <article className="admin-stat"><div className="admin-stat-top"><span>Registered users</span><span className="admin-stat-icon"><Users size={17}/></span></div><strong>{loading ? "—" : data?.metrics.totalUsers ?? 0}</strong><small>Merchant accounts on platform</small></article>
        <article className="admin-stat"><div className="admin-stat-top"><span>Payment links</span><span className="admin-stat-icon"><Link2 size={17}/></span></div><strong>{loading ? "—" : totalLinks}</strong><small>Links created across accounts</small></article>
        <article className="admin-stat"><div className="admin-stat-top"><span>Paid orders</span><span className="admin-stat-icon"><CheckCircle2 size={17}/></span></div><strong>{loading ? "—" : data?.metrics.paidOrders ?? 0}</strong><small>Orders recorded with paid status</small></article>
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <div><div className="admin-kicker"><Activity size={13}/> ACCOUNT MANAGEMENT</div><h2>Merchants & plan access</h2><p>Search accounts, review current plans and apply subscription access changes.</p>{lastUpdated && <div className="admin-panel-meta">Last refreshed at {lastUpdated} · {premiumUsers} paid-plan accounts</div>}</div>
          <button className="admin-control-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} className={loading ? "spin" : ""}/>{loading ? "Loading" : "Refresh"}</button>
        </div>

        {error && <p className="admin-alert error" role="alert">{error}</p>}
        {notice && <p className="admin-alert success" role="status">{notice}</p>}

        <div className="admin-toolbar">
          <label className="admin-search"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search business, email or UID" aria-label="Search merchants"/></label>
          <label style={{display:"flex",alignItems:"center",gap:7}}><Filter size={14} color="#91a3bf"/><select aria-label="Filter by plan" value={planFilter} onChange={event => setPlanFilter(event.target.value)}><option value="all">All plans</option>{planOptions.map(plan => <option key={plan.value} value={plan.value}>{plan.label}</option>)}</select></label>
          <button className="admin-control-button" type="button" onClick={() => setSortByLinks(value => !value)}><ArrowDownUp size={14}/>{sortByLinks ? "Most links first" : "Sort by links"}</button>
        </div>

        {loading ? <div className="admin-empty"><RefreshCw size={20} className="spin"/>Loading merchant accounts…</div> :
          filteredUsers.length === 0 ? <div className="admin-empty"><Users size={23}/>{users.length ? "No merchants match these filters." : "No user accounts yet."}{(query || planFilter !== "all") && <div style={{marginTop:12}}><button className="admin-control-button admin-clear" type="button" onClick={() => {setQuery("");setPlanFilter("all");}}> <X size={13}/> Clear filters</button></div>}</div> :
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Merchant</th><th>Email</th><th>Current plan</th><th>Links</th><th>Manage access</th></tr></thead><tbody>
            {filteredUsers.map(user => <tr key={user.uid}>
              <td><span className="admin-user-name">{user.businessName || "Unnamed business"}</span><span className="admin-user-id" title={user.uid}>{user.uid}</span></td>
              <td className="admin-email">{user.email || "—"}</td>
              <td><span className={`admin-plan-chip ${user.plan === "business" ? "business" : user.plan === "free" ? "free" : ""}`}>{planLabel(user.plan || "free")}</span></td>
              <td>{user.paymentLinks ?? 0}</td>
              <td><div className="admin-plan-editor"><select aria-label={`Plan for ${user.email}`} value={selectedPlans[user.uid] || user.plan || "free"} onChange={event => setSelectedPlans(current => ({...current,[user.uid]:event.target.value}))}>{planOptions.map(plan => <option key={plan.value} value={plan.value}>{plan.label}</option>)}</select><button type="button" className="admin-apply" disabled={grantingUid === user.uid || (selectedPlans[user.uid] || user.plan || "free") === (user.plan || "free")} onClick={() => void grantPlan(user.uid)}>{grantingUid === user.uid ? "Saving…" : "Apply"}</button></div></td>
            </tr>)}
          </tbody></table></div>
        }
        <div className="admin-results"><span>Showing {filteredUsers.length} of {users.length} accounts</span>{(query || planFilter !== "all") && <button type="button" className="admin-control-button admin-clear" onClick={() => {setQuery("");setPlanFilter("all");}}> <X size={13}/> Clear filters</button>}</div>
      </div>
      <AdminContributions />
      <p className="admin-footnote">Plan changes grant or revoke software access only; they do not collect subscription fees or verify customer payments. Selecting Free revokes paid access. All displayed metrics come from the existing admin dashboard service.</p>
    </section>
  );
}
