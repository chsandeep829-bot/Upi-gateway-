"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Activity, BellRing, FileText, RefreshCw } from "lucide-react";

type LinkRow = { id: string; status: string };
type TransactionRow = { id: string; amount_minor: number; currency: string; status: string; created_at: string };
type EventRow = { eventId: string; category: string; packageName: string; postedAt: number; receivedAt: string };

async function getJson<T>(path: string): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Sign in to load workspace activity.");
  const token = await user.getIdToken();
  const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not load workspace activity.");
  return data as T;
}

export default function DashboardSnapshot() {
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const [linkData, transactionData, eventData] = await Promise.all([
        getJson<{ links: LinkRow[] }>("/api/merchant/payment-links"),
        getJson<{ transactions: TransactionRow[] }>("/api/merchant/transactions?limit=5"),
        getJson<{ events: EventRow[] }>("/api/notification/events")
      ]);
      setLinks(linkData.links || []);
      setTransactions(transactionData.transactions || []);
      setEvents(eventData.events || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspace activity.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  const activeLinks = links.filter(link => link.status === "active").length;
  const activity = [
    ...transactions.map(item => ({
      key: "tx-" + item.id,
      title: "Test transaction record",
      detail: `${item.currency} ${(Number(item.amount_minor) / 100).toFixed(2)} · ${item.status}`,
      date: new Date(item.created_at).getTime(),
      kind: "test" as const
    })),
    ...events.map(item => ({
      key: "event-" + item.eventId,
      title: "Notification metadata received",
      detail: `${item.category.toUpperCase()} · ${item.packageName}`,
      date: Number(item.postedAt),
      kind: "event" as const
    }))
  ].sort((a, b) => b.date - a.date).slice(0, 5);

  return <section className="dashboard-snapshot" aria-label="Workspace activity summary">
    <div className="snapshot-heading">
      <div><div className="eyebrow">LIVE WORKSPACE DATA</div><h2>Activity snapshot</h2><p>Counts and test records from your existing merchant APIs.</p></div>
      <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} className={loading ? "spin" : ""}/>{loading ? "Refreshing" : "Refresh"}</button>
    </div>
    {error && <p className="tool-error" role="alert">{error}</p>}
    <div className="snapshot-metrics">
      <article className="snapshot-metric"><span><FileText size={17}/> Payment links</span><strong>{loading ? "—" : links.length}</strong><small>{loading ? "Loading" : activeLinks + " active"}</small></article>
      <article className="snapshot-metric"><span><Activity size={17}/> Test transactions</span><strong>{loading ? "—" : transactions.length}</strong><small>Latest 5 records</small></article>
      <article className="snapshot-metric"><span><BellRing size={17}/> Notification events</span><strong>{loading ? "—" : events.length}</strong><small>Recent metadata only</small></article>
    </div>
    <div className="snapshot-activity">
      <div className="snapshot-activity-heading"><strong>Recent activity</strong><span>Latest 5</span></div>
      {loading ? <p className="empty-state">Loading recent activity…</p> : activity.length === 0 ? <p className="empty-state">No activity recorded yet. Create a test link or connect your Android companion app.</p> : activity.map(item => <div className="snapshot-activity-row" key={item.key}>
        <span className={item.kind === "event" ? "snapshot-dot event" : "snapshot-dot"} />
        <div><strong>{item.title}</strong><small>{item.detail}</small></div>
        <time>{Number.isFinite(item.date) ? new Date(item.date).toLocaleString() : "—"}</time>
      </div>)}
    </div>
    <p className="snapshot-disclaimer">Test records and notification events are operational metadata only. They do not establish that funds were received or settled.</p>
  </section>;
}
