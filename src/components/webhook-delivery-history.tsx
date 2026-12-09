"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { RefreshCw } from "lucide-react";

type Delivery = {
  id: string; event_id: string; status: string; attempts: number;
  last_http_status: number | null; last_error: string | null;
  delivered_at: string | null; next_attempt_at: string; created_at: string;
  event_type: string; order_ref: string; amount_minor: number; currency: string;
};

export default function WebhookDeliveryHistory() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const query = new URLSearchParams({ limit: "30" });
      if (status) query.set("status", status);
      const response = await fetch(`/api/merchant/webhook-deliveries?${query}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load delivery history.");
      setDeliveries(data.deliveries || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load delivery history.");
    } finally { setLoading(false); }
  }, [status]);

  useEffect(() => { void refresh(); }, [refresh]);

  return <div className="asset-section" id="webhook-delivery-history">
    <div className="asset-heading">
      <strong>Delivery history</strong>
      <div className="overview-actions">
        <select aria-label="Filter webhook deliveries" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option><option value="sending">Sending</option>
          <option value="retrying">Retrying</option><option value="delivered">Delivered</option>
          <option value="failed">Failed</option><option value="paused">Paused</option>
        </select>
        <button type="button" className="refresh-button" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={14}/><span>{loading ? "Loading…" : "Refresh"}</span>
        </button>
      </div>
    </div>
    <p className="tool-help">Signed event deliveries to your configured endpoint. Provider events remain review-required and are not proof of settled funds.</p>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {!error && !loading && deliveries.length === 0 && <p className="empty-state">No webhook deliveries found for this filter.</p>}
    {deliveries.map(item => <div className="asset-item" key={item.id}>
      <span><strong>{item.event_type}</strong> · {item.status.replace("_", " ")}</span>
      <small>{item.order_ref} · {item.currency} {(Number(item.amount_minor) / 100).toFixed(2)} · {item.attempts} attempts · HTTP {item.last_http_status ?? "—"}</small>
      {item.last_error && <small>{item.last_error}</small>}
      <small>{item.delivered_at ? `Delivered ${new Date(item.delivered_at).toLocaleString()}` : `Created ${new Date(item.created_at).toLocaleString()} · Next attempt ${new Date(item.next_attempt_at).toLocaleString()}`}</small>
    </div>)}
  </div>;
}
