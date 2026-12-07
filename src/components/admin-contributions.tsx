"use client";

import { useEffect, useMemo, useState } from "react";
import { auth } from "@/lib/firebase";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, Heart, RefreshCw, QrCode } from "lucide-react";

type Campaign = { id: string; public_slug: string; title: string; upi_id: string; payee_name: string; active: number; created_at: string; url: string };
type Contribution = { id: string; contributor_name: string; amount_minor: number; amount: string; transaction_ref: string | null; created_at: string; title: string };

function localDateKey(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown-date";
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
function csvCell(value: unknown) {
  const text = String(value ?? "");
  return '"' + text.replace(/"/g, '""') + '"';
}
function downloadCsv(rows: Contribution[], filename: string) {
  const ordered = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const counts = new Map<string, number>();
  const lines = [["S.No", "Payer name", "Amount (INR)", "Date", "Time", "Transaction reference", "Campaign"].map(csvCell).join(",")];
  for (const item of ordered) {
    const key = localDateKey(item.created_at);
    const serial = (counts.get(key) || 0) + 1;
    counts.set(key, serial);
    const date = new Date(item.created_at);
    lines.push([
      serial,
      item.contributor_name || "Unknown payer",
      (Number(item.amount_minor) / 100).toFixed(2),
      Number.isNaN(date.getTime()) ? key : date.toLocaleDateString(),
      Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString(),
      item.transaction_ref || "",
      item.title || ""
    ].map(csvCell).join(","));
  }
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function AdminContributions() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [title, setTitle] = useState("Support our work");
  const [upiId, setUpiId] = useState("");
  const [payeeName, setPayeeName] = useState("");
  const [selectedDay, setSelectedDay] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function token() {
    const user = auth?.currentUser;
    if (!user) throw new Error("Please sign in again.");
    return user.getIdToken();
  }
  async function refresh(silent = false) {
    if (!silent) setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/contributions", { headers: { Authorization: "Bearer " + await token() }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load contribution data.");
      setCampaigns(data.campaigns || []); setContributions(data.contributions || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load contribution data."); }
    finally { if (!silent) setLoading(false); }
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/contributions", {
        method: "POST",
        headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" },
        body: JSON.stringify({ title, upiId, payeeName })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create QR.");
      setNotice("Public contribution page created.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create QR."); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    void refresh();
    // Keep the admin register current when a new notification is forwarded.
    const interval = window.setInterval(() => { void refresh(true); }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  const days = useMemo(() => {
    const unique = Array.from(new Set(contributions.map(c => localDateKey(c.created_at)))).filter(d => d !== "unknown-date").sort().reverse();
    return unique;
  }, [contributions]);
  const dailyContributions = useMemo(
    () => selectedDay === "all" ? contributions : contributions.filter(c => localDateKey(c.created_at) === selectedDay),
    [contributions, selectedDay]
  );
  const dailyTotal = dailyContributions.reduce((sum, c) => sum + Number(c.amount_minor || 0), 0);
  const dayLabel = (key: string) => {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  };

  return <section className="admin-panel" style={{marginTop:20}}>
    <div className="admin-panel-head"><div><div className="admin-kicker"><Heart size={14}/> OWNER-ONLY TOOL</div><h2>Contributions</h2><p>Create a public amount-free UPI QR. Each incoming contribution is listed separately and grouped by payment date.</p></div><button className="admin-control-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/>{loading ? "Loading" : "Refresh"}</button></div>
    {error && <p className="admin-alert error">{error}</p>}{notice && <p className="admin-alert success">{notice}</p>}
    <form onSubmit={create} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,marginBottom:18}}>
      <label className="field-label">Campaign title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={80} required /></label>
      <label className="field-label">UPI ID<input value={upiId} onChange={e=>setUpiId(e.target.value)} placeholder="name@bank" required /></label>
      <label className="field-label">Payee name<input value={payeeName} onChange={e=>setPayeeName(e.target.value)} placeholder="Name shown in UPI app" maxLength={80} required /></label>
      <button className="admin-control-button" type="submit" disabled={busy}>{busy ? "Creating…" : <><QrCode size={15}/> Create public QR</>}</button>
    </form>
    <p className="admin-footnote">The QR uses the shared contribution note MBG-SUPPORT. Each incoming notification is recorded separately; payer names appear only when supplied by the payment notification. Notifications are not independent bank settlement confirmation.</p>
    <h3 style={{fontSize:15,margin:"22px 0 10px"}}>Public contribution pages</h3>
    {campaigns.length === 0 && !loading ? <p className="admin-empty">No contribution QR created yet.</p> : campaigns.map(c => {
      const uri = "upi://pay?pa=" + encodeURIComponent(c.upi_id) + "&pn=" + encodeURIComponent(c.payee_name) + "&cu=INR&tn=" + encodeURIComponent(c.title + " MBG-SUPPORT");
      return <div key={c.id} style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap",padding:14,border:"1px solid #34435e",borderRadius:12,marginBottom:10}}>
        <div style={{background:"#fff",padding:8,borderRadius:8}}><QRCodeSVG value={uri} size={124} level="M" /></div>
        <div style={{flex:"1 1 220px",minWidth:0}}><strong>{c.title}</strong><p className="admin-footnote">{c.upi_id} · {c.payee_name}</p><p className="admin-footnote">Contribution reference: MBG-SUPPORT</p><a href={c.url} target="_blank" rel="noreferrer" style={{color:"#9fc3ff",overflowWrap:"anywhere"}}>{c.url}</a><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="admin-control-button" type="button" onClick={()=>{void navigator.clipboard.writeText(c.url);setNotice("Contribution link copied.");}}><Copy size={14}/> Copy link</button><a className="admin-control-button" href={c.url} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Open page</a></div></div>
      </div>;
    })}
    <style>{`
      .contribution-export{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0 16px}
      .contribution-export .admin-control-button{flex:1 1 190px;white-space:normal;min-height:46px}
      .contribution-mobile-list{display:none}
      .contribution-mobile-card{padding:13px;border:1px solid #293b56;border-radius:12px;background:#101b2d;margin:9px 0}
      .contribution-mobile-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
      .contribution-mobile-name{font-weight:700;overflow-wrap:anywhere}
      .contribution-mobile-amount{font-weight:800;color:#b9d4ff;white-space:nowrap}
      .contribution-mobile-meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;color:#9aacc6;font-size:11px}
      .contribution-mobile-meta span{overflow-wrap:anywhere}
      @media(max-width:600px){.contribution-export{display:grid;grid-template-columns:1fr}.contribution-export .admin-control-button{width:100%;justify-content:center}.contribution-desktop-table{display:none}.contribution-mobile-list{display:block}}
    `}</style>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",margin:"24px 0 10px"}}>
      <div><h3 style={{fontSize:15,margin:0}}>Contribution history</h3><p className="admin-footnote" style={{margin:"5px 0 0"}}>{dailyContributions.length} payments · Total ₹{(dailyTotal / 100).toFixed(2)}</p></div>
      <select aria-label="Filter contributions by date" value={selectedDay} onChange={e=>setSelectedDay(e.target.value)} className="admin-control-button" style={{maxWidth:220,width:"100%"}}>
        <option value="all">All days</option>
        {days.map(day=><option key={day} value={day}>{dayLabel(day)}</option>)}
      </select>
    </div>
    <div className="contribution-export">
      <button className="admin-control-button" type="button" disabled={!dailyContributions.length} onClick={()=>downloadCsv(dailyContributions, selectedDay === "all" ? "all-contributions.csv" : "contributions-" + selectedDay + ".csv")}><Download size={15}/>{selectedDay === "all" ? "Download selected list (CSV)" : "Download this day (CSV)"}</button>
      <button className="admin-control-button" type="button" disabled={!contributions.length} onClick={()=>downloadCsv(contributions, "all-contributions.csv")}><Download size={15}/>Download all contributions (CSV for Excel)</button>
    </div>
    {dailyContributions.length === 0 ? <p className="admin-empty">{loading ? "Loading contributions…" : "No contribution notifications recorded for this date yet."}</p> : <>
      <div className="admin-table-wrap contribution-desktop-table"><table className="admin-table" style={{minWidth:650}}><thead><tr><th>S.No</th><th>Payer name</th><th>Amount</th><th>Campaign</th><th>Transaction ref</th><th>Received</th></tr></thead><tbody>{[...dailyContributions].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((c,index,items)=>{const serial=items.slice(0,index+1).filter(item=>localDateKey(item.created_at)===localDateKey(c.created_at)).length;return <tr key={c.id}><td>{serial}</td><td><strong>{c.contributor_name || "Unknown payer"}</strong></td><td>₹{c.amount}</td><td>{c.title}</td><td>{c.transaction_ref || "Not supplied"}</td><td>{new Date(c.created_at).toLocaleString()}</td></tr>})}</tbody></table></div>
      <div className="contribution-mobile-list">{[...dailyContributions].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((c,index,items)=>{const serial=items.slice(0,index+1).filter(item=>localDateKey(item.created_at)===localDateKey(c.created_at)).length;return <article className="contribution-mobile-card" key={c.id}><div className="contribution-mobile-top"><div><div className="admin-footnote">Payment #{serial}</div><div className="contribution-mobile-name">{c.contributor_name || "Unknown payer"}</div></div><div className="contribution-mobile-amount">₹{c.amount}</div></div><div className="contribution-mobile-meta"><span>Campaign<br/><strong>{c.title}</strong></span><span>Received<br/><strong>{new Date(c.created_at).toLocaleString()}</strong></span><span>Transaction ref<br/><strong>{c.transaction_ref || "Not supplied"}</strong></span></div></article>})}</div>
    </>}
  </section>;
}
