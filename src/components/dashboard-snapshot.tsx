"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Activity, FileText, RefreshCw } from "lucide-react";

type LinkRow = { id: string; status: string };
type TransactionRow = { id: string; amount_minor: number; currency: string; status: string; created_at: string };

async function getJson<T>(path:string):Promise<T>{
  const user=auth?.currentUser;
  if(!user)throw new Error("Sign in to load workspace activity.");
  const token=await user.getIdToken();
  const response=await fetch(path,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Could not load workspace activity.");
  return data as T;
}

export default function DashboardSnapshot(){
  const [links,setLinks]=useState<LinkRow[]>([]);
  const [transactions,setTransactions]=useState<TransactionRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  async function refresh(){
    setLoading(true);
    try{
      const [linkData,transactionData]=await Promise.all([
        getJson<{links:LinkRow[]}>("/api/merchant/payment-links"),
        getJson<{transactions:TransactionRow[]}>("/api/merchant/transactions?limit=5")
      ]);
      setLinks(linkData.links||[]);setTransactions(transactionData.transactions||[]);setError("");
    }catch(err){setError(err instanceof Error?err.message:"Could not load workspace activity.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();},[]);
  const activeLinks=links.filter(link=>link.status==="active").length;
  const activity=transactions.map(item=>({key:item.id,title:"Transaction record",detail:`${item.currency} ${(Number(item.amount_minor)/100).toFixed(2)} · ${item.status}`,date:new Date(item.created_at).getTime()})).sort((a,b)=>b.date-a.date).slice(0,5);
  return <section className="dashboard-snapshot" aria-label="Workspace activity summary">
    <div className="snapshot-heading"><div><div className="eyebrow">LIVE WORKSPACE DATA</div><h2>Activity snapshot</h2><p>Payment links and transaction records from your merchant workspace.</p></div><button className="refresh-button" type="button" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={15} className={loading?"spin":""}/>{loading?"Refreshing":"Refresh"}</button></div>
    {error&&<p className="tool-error" role="alert">{error}</p>}
    <div className="snapshot-metrics"><article className="snapshot-metric"><span><FileText size={17}/> Payment links</span><strong>{loading?"—":links.length}</strong><small>{loading?"Loading":activeLinks+" active"}</small></article><article className="snapshot-metric"><span><Activity size={17}/> Transactions</span><strong>{loading?"—":transactions.length}</strong><small>Latest 5 records</small></article></div>
    <div className="snapshot-activity"><div className="snapshot-activity-heading"><strong>Recent transactions</strong><span>Latest 5</span></div>{loading?<p className="empty-state">Loading recent activity…</p>:activity.length===0?<p className="empty-state">No transactions recorded yet. Create a payment link to get started.</p>:activity.map(item=><div className="snapshot-activity-row" key={item.key}><span className="snapshot-dot"/><div><strong>{item.title}</strong><small>{item.detail}</small></div><time>{Number.isFinite(item.date)?new Date(item.date).toLocaleString():"—"}</time></div>)}</div>
    <p className="snapshot-disclaimer">A transaction is considered paid only when the connected payment provider confirms it through an authenticated server integration.</p>
  </section>;
}
