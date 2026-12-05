"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { RefreshCw } from "lucide-react";

type ReconciliationOrder = {
  id: string; orderRef: string; amountMinor: number; currency: string; status: "pending" | "needs_review" | "paid" | "failed";
  providerCode: string; providerTransactionId: string | null; paidAt: string | null; reviewReason?: string | null; refundStatus?: string;
  description: string; customerName: string; createdAt: string;
};
type Totals = Record<string, { count: number; amountMinor: number }>;

const inr = (minor: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(minor / 100);

export default function OrderReconciliation() {
  const [orders, setOrders] = useState<ReconciliationOrder[]>([]);
  const [summary, setSummary] = useState<Totals>({});
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Sign in to view order reconciliation.");
      const token = await user.getIdToken();
      const query = filter === "all" ? "" : `?status=${filter}`;
      const response = await fetch(`/api/merchant/reconciliation${query}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load reconciliation.");
      setOrders(data.orders || []);
      setSummary(data.summary || {});
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reconciliation.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void refresh(); }, [filter]);

  const cardStyle = { border: "1px solid #dbe3ef", borderRadius: 12, padding: 14, background: "#fff", color: "#0f172a" };
  return <section style={{margin:"24px 0",padding:18,border:"1px solid #dbe3ef",borderRadius:18,background:"#f8fafc"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><div className="eyebrow">MERCHANT OPERATIONS</div><h2 style={{margin:"5px 0",fontSize:21}}>Order reconciliation</h2><p style={{margin:0,fontSize:12,color:"#64748b"}}>Orders are reconciled only from verified provider events.</p></div>
      <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/> Refresh</button>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:9,margin:"16px 0"}}>
      {["pending","needs_review","paid","failed"].map(key=><div key={key} style={cardStyle}><div style={{fontSize:10,color:"#64748b",textTransform:"uppercase"}}>{key}</div><strong style={{fontSize:21}}>{summary[key]?.count || 0}</strong><div style={{fontSize:10,color:"#64748b"}}>{inr(summary[key]?.amountMinor || 0)}</div></div>)}
    </div>
    <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:12}}>
      <label htmlFor="reconciliation-filter" style={{fontSize:11,fontWeight:700,color:"#475569"}}>Status</label>
      <select id="reconciliation-filter" value={filter} onChange={e=>setFilter(e.target.value)} style={{border:"1px solid #cbd5e1",borderRadius:8,padding:"8px 10px",background:"#fff",color:"#0f172a",fontSize:12}}>
        <option value="all">All orders</option><option value="pending">Pending</option><option value="needs_review">Needs review</option><option value="paid">Paid</option><option value="failed">Failed</option>
      </select>
    </div>
    {error&&<p role="alert" style={{color:"#b91c1c",fontSize:12}}>{error}</p>}
    {loading?<p style={{fontSize:12,color:"#64748b"}}>Loading orders…</p>:orders.length===0?<p style={{fontSize:12,color:"#64748b"}}>No orders found for this filter.</p>:
      <div style={{display:"grid",gap:9}}>
        {orders.map(order=><article key={order.id} style={{...cardStyle,display:"grid",gap:7}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
            <strong style={{fontSize:13,overflowWrap:"anywhere"}}>{order.orderRef}</strong>
            <span style={{fontSize:10,fontWeight:800,padding:"4px 8px",borderRadius:20,background:order.status==="paid"?"#dcfce7":order.status==="failed"?"#fee2e2":order.status==="needs_review"?"#fef3c7":"#dbeafe",color:order.status==="paid"?"#166534":order.status==="failed"?"#991b1b":order.status==="needs_review"?"#92400e":"#1e40af"}}>{order.status.toUpperCase()}</span>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:12}}><span style={{color:"#64748b"}}>{order.description || order.customerName || "UPI payment"}</span><strong>{inr(order.amountMinor)}</strong></div>
          <div style={{fontSize:10,color:"#64748b"}}>Method: {order.providerCode}{order.providerTransactionId ? ` · Provider Txn: ${order.providerTransactionId}` : ""}</div>
          {order.reviewReason&&<div style={{fontSize:10,color:"#92400e"}}>Review: {order.reviewReason}</div>}{order.refundStatus&&order.refundStatus!=="none"&&<div style={{fontSize:10,color:"#64748b"}}>Refund: {order.refundStatus}</div>}{order.paidAt&&<div style={{fontSize:10,color:"#64748b"}}>Confirmed: {new Date(order.paidAt).toLocaleString("en-IN")}</div>}
        </article>)}
      </div>}
    <small style={{display:"block",marginTop:12,fontSize:10,color:"#64748b",lineHeight:1.5}}>A customer return, UPI app success screen, screenshot or entered UTR does not change this status. Configure a real PSP webhook adapter before treating paid status as settlement confirmation.</small>
  </section>;
}
