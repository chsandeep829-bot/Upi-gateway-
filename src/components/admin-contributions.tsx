"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { QRCodeSVG } from "qrcode.react";
import { Copy, ExternalLink, Heart, RefreshCw, QrCode } from "lucide-react";

type Campaign = { id: string; public_slug: string; title: string; upi_id: string; payee_name: string; active: number; created_at: string; url: string };
type Contribution = { id: string; contributor_name: string; amount_minor: number; amount: string; transaction_ref: string | null; created_at: string; title: string };

export default function AdminContributions() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [title, setTitle] = useState("Support our work");
  const [upiId, setUpiId] = useState("");
  const [payeeName, setPayeeName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function token() {
    const user = auth?.currentUser;
    if (!user) throw new Error("Please sign in again.");
    return user.getIdToken();
  }
  async function refresh() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/contributions", { headers: { Authorization: "Bearer " + await token() }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load contribution data.");
      setCampaigns(data.campaigns || []); setContributions(data.contributions || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load contribution data."); }
    finally { setLoading(false); }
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
  useEffect(() => { void refresh(); }, []);

  return <section className="admin-panel" style={{marginTop:20}}>
    <div className="admin-panel-head"><div><div className="admin-kicker"><Heart size={14}/> OWNER-ONLY TOOL</div><h2>Contributions</h2><p>Create a public amount-free UPI QR. Anyone can scan and choose their amount; contribution records stay in this admin dashboard.</p></div><button className="admin-control-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/>{loading ? "Loading" : "Refresh"}</button></div>
    {error && <p className="admin-alert error">{error}</p>}{notice && <p className="admin-alert success">{notice}</p>}
    <form onSubmit={create} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,marginBottom:18}}>
      <label className="field-label">Campaign title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={80} required /></label>
      <label className="field-label">UPI ID<input value={upiId} onChange={e=>setUpiId(e.target.value)} placeholder="name@bank" required /></label>
      <label className="field-label">Payee name<input value={payeeName} onChange={e=>setPayeeName(e.target.value)} placeholder="Name shown in UPI app" maxLength={80} required /></label>
      <button className="admin-control-button" type="submit" disabled={busy}>{busy ? "Creating…" : <><QrCode size={15}/> Create public QR</>}</button>
    </form>
    <p className="admin-footnote">Use a dedicated UPI ID for contributions if possible. An amount-free QR cannot carry a unique order ID, and payer names are only available when the payment notification includes them. A notification alone is not independent bank settlement confirmation.</p>
    <h3 style={{fontSize:15,margin:"22px 0 10px"}}>Public contribution pages</h3>
    {campaigns.length === 0 && !loading ? <p className="admin-empty">No contribution QR created yet.</p> : campaigns.map(c => {
      const uri = "upi://pay?pa=" + encodeURIComponent(c.upi_id) + "&pn=" + encodeURIComponent(c.payee_name) + "&cu=INR&tn=" + encodeURIComponent(c.title);
      return <div key={c.id} style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap",padding:14,border:"1px solid #34435e",borderRadius:12,marginBottom:10}}>
        <div style={{background:"#fff",padding:8,borderRadius:8}}><QRCodeSVG value={uri} size={124} level="M" /></div>
        <div style={{flex:"1 1 220px",minWidth:0}}><strong>{c.title}</strong><p className="admin-footnote">{c.upi_id} · {c.payee_name}</p><a href={c.url} target="_blank" rel="noreferrer" style={{color:"#9fc3ff",overflowWrap:"anywhere"}}>{c.url}</a><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button className="admin-control-button" type="button" onClick={()=>{void navigator.clipboard.writeText(c.url);setNotice("Contribution link copied.");}}><Copy size={14}/> Copy link</button><a className="admin-control-button" href={c.url} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Open page</a></div></div>
      </div>;
    })}
    <h3 style={{fontSize:15,margin:"24px 0 10px"}}>Contribution history</h3>
    {contributions.length === 0 ? <p className="admin-empty">No contribution notifications recorded yet.</p> : <div className="admin-table-wrap"><table className="admin-table" style={{minWidth:600}}><thead><tr><th>Contributor</th><th>Amount</th><th>Campaign</th><th>Transaction ref</th><th>Received</th></tr></thead><tbody>{contributions.map(c=><tr key={c.id}><td><strong>Thank you, {c.contributor_name}!</strong></td><td>₹{c.amount}</td><td>{c.title}</td><td>{c.transaction_ref || "Not supplied"}</td><td>{new Date(c.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>}
  </section>;
}
