"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Activity, RefreshCw, ShieldAlert, Clock3, Copy, CheckCircle2, XCircle, Webhook } from "lucide-react";

type ForwardedEvent = {
  id: string; source: string; app_name: string | null; sender: string | null; title: string | null;
  message: string; received_at: string | null; device_label: string | null; created_at: string;
  matchStatus?: string; matchedOrderRef?: string | null; matchedOrderStatus?: string | null; notificationAmountMinor?: number | null;
};
type WebhookEvent = {
  id: string; event_id: string; event_type: string; order_ref: string; amount_minor: number; currency: string;
  transaction_id: string; provider_code: string; merchant_account_id: string; review_status: string;
  created_at: string; operator_reviewed_at?: string | null; operator_reviewed_by?: string | null;
};
type WebhookSettings = { intakeUrl: string; providerConfigured: boolean; providerCode: string | null; secretConfigured: boolean };

async function merchantRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

const samplePayload = JSON.stringify({
  eventId: "evt_sample_000001", eventType: "payment.succeeded", orderRef: "MBG-ABC1234567",
  amountMinor: 12500, currency: "INR", transactionId: "txn_sample_123",
  providerCode: "your_provider_code", merchantAccountId: "your_assigned_account_id"
}, null, 2);

export default function PaymentVerification() {
  const [events, setEvents] = useState<ForwardedEvent[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEvent[]>([]);
  const [settings, setSettings] = useState<WebhookSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyEvent, setBusyEvent] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async (quiet = false) => {
    try {
      const [queue, config] = await Promise.all([
        merchantRequest<{ events: ForwardedEvent[]; webhookEvents: WebhookEvent[] }>("/api/merchant/payment-verification?limit=100"),
        merchantRequest<WebhookSettings>("/api/merchant/webhook-settings")
      ]);
      setEvents(Array.isArray(queue.events) ? queue.events : []);
      setWebhookEvents(Array.isArray(queue.webhookEvents) ? queue.webhookEvents : []);
      setSettings(config);
      setLastUpdated(new Date());
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Refresh failed."); }
    finally { if (!quiet) setLoading(false); }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 10000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function review(eventId: string, decision: "approve" | "reject") {
    setBusyEvent(eventId); setError("");
    try {
      await merchantRequest("/api/merchant/payment-verification", "POST", { eventId, decision });
      await refresh(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Review action failed."); }
    finally { setBusyEvent(""); }
  }

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return <section className="profile-page">
    <div className="eyebrow">PAYMENT OPERATIONS</div>
    <h1>Payment Verification & Reconciliation</h1>
    <p>Review Android notification matches and signed webhook events. Operator review is not independent bank verification.</p>

    <div className="provider-form-card">
      <div className="tool-row">
        <div><strong><Webhook size={17}/> Signed webhook intake</strong><p className="tool-help">Generic signed-event review endpoint · No secret is displayed here</p></div>
        <button className="refresh-button" type="button" onClick={() => void refresh()}><RefreshCw size={15}/> Refresh</button>
      </div>
      {settings && <>
        <div className="tool-row"><span>Intake URL</span><strong className="webhook-url">{settings.intakeUrl}</strong><button className="refresh-button" type="button" onClick={() => void copy(settings.intakeUrl)}><Copy size={14}/> Copy</button></div>
        <div className="tool-row"><span>PAYMENT_PROVIDER_CODE</span><span className={settings.providerConfigured ? "provider-success" : "provider-pending"}>{settings.providerConfigured ? `Configured · ${settings.providerCode}` : "Missing server configuration"}</span></div>
        <div className="tool-row"><span>PAYMENT_WEBHOOK_SECRET</span><span className={settings.secretConfigured ? "provider-success" : "provider-pending"}>{settings.secretConfigured ? "Configured · hidden" : "Missing server configuration"}</span></div>
        <p className="tool-help">Send the exact UTF-8 JSON body with <code>X-Payment-Signature: sha256=HEX_HMAC_SHA256</code>. Compute HMAC-SHA256 over the raw request body using your server-side webhook secret. Never put that secret in browser code.</p>
        <pre className="webhook-sample">{samplePayload}</pre>
        <button className="refresh-button" type="button" onClick={() => void copy(samplePayload)}><Copy size={14}/> {copied ? "Copied" : "Copy sample payload"}</button>
      </>}
    </div>

    <div className="provider-form-card">
      <div className="tool-row">
        <div><strong><Activity size={17}/> Incoming signed webhook events</strong><p className="tool-help">Auto-refreshes every 10 seconds · Showing latest 100</p></div>
        <span className="tool-help">Last updated: {lastUpdated ? lastUpdated.toLocaleTimeString() : "Loading…"}</span>
      </div>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {loading ? <p className="tool-help">Loading reconciliation queue…</p> : webhookEvents.length === 0 ?
        <div className="empty-state"><Clock3 size={22}/><strong>No signed webhook events yet</strong><p>Events that pass signature, provider, account and order checks will appear here for operator review.</p></div> :
        <div className="forwarded-event-list">{webhookEvents.map(event => <article className="forwarded-event" key={event.id}>
          <div className="tool-row"><strong>{event.event_type}</strong><span className={event.review_status === "needs_review" ? "provider-pending" : "provider-success"}>{event.review_status === "needs_review" ? "Needs Review" : event.review_status.replaceAll("_", " ")}</span></div>
          <p className="tool-help">Order: <strong>{event.order_ref}</strong> · Amount: <strong>₹{(event.amount_minor / 100).toFixed(2)}</strong> ({event.amount_minor} paise)</p>
          <p className="tool-help">Event ID: <code>{event.event_id}</code></p>
          <p className="tool-help">Transaction ID: <code>{event.transaction_id}</code></p>
          <p className="tool-help">Provider: <code>{event.provider_code}</code> · Account: <code>{event.merchant_account_id}</code></p>
          <p className="tool-help">Received: {new Date(event.created_at).toLocaleString()}</p>
          {event.review_status === "needs_review" ? <div className="overview-actions">
            <button className="hero-action" disabled={busyEvent === event.event_id} onClick={() => void review(event.event_id, "approve")}><CheckCircle2 size={15}/> {busyEvent === event.event_id ? "Saving…" : "Approve / Mark Reviewed"}</button>
            <button className="overview-secondary" disabled={busyEvent === event.event_id} onClick={() => void review(event.event_id, "reject")}><XCircle size={15}/> Reject</button>
          </div> : <p className="tool-help">Operator reviewed at {event.operator_reviewed_at ? new Date(event.operator_reviewed_at).toLocaleString() : "recorded"} · This is not bank verification.</p>}
        </article>)}</div>}
    </div>

    <div className="provider-form-card">
      <div className="tool-row"><div><strong><Activity size={17}/> Android notification events</strong><p className="tool-help">The server automatically accepts an active order only when its generated Order ID and exact INR amount both match.</p></div></div>
      {events.length === 0 ? <div className="empty-state"><Clock3 size={22}/><strong>No forwarded notifications yet</strong><p>Connect your Android Notification Forwarder app to see notification events here.</p></div> :
        <div className="forwarded-event-list">{events.map(event => <article className="forwarded-event" key={event.id}>
          <div className="tool-row"><strong>{event.source === "bank_sms" ? "Bank SMS" : event.app_name || "UPI notification"}</strong><span className={event.matchStatus === "notification_auto_accepted" ? "provider-success" : "provider-pending"}>{event.matchStatus === "notification_auto_accepted" ? "Auto accepted · Order ID + amount matched" : event.matchStatus === "order_and_amount_match" ? "Order ID + amount matched · processing" : event.matchStatus === "order_match_amount_mismatch" ? "Amount Mismatch · remains pending" : "Pending / No order match"}</span></div>
          {event.title && <strong>{event.title}</strong>}
          {event.sender && <p className="tool-help">Sender: {event.sender}</p>}
          {event.matchedOrderRef && <p className="tool-help">Order: {event.matchedOrderRef}{event.notificationAmountMinor !== null && event.notificationAmountMinor !== undefined ? ` · Notification amount ₹${(event.notificationAmountMinor / 100).toFixed(2)}` : ""}</p>}
          <p className="forwarded-event-message">{event.message}</p>
          <div className="tool-help">{event.received_at ? new Date(event.received_at).toLocaleString() : new Date(event.created_at).toLocaleString()} {event.device_label ? `· ${event.device_label}` : ""}</div>
        </article>)}</div>}
    </div>
    <div className="notice credential-safety"><ShieldAlert size={18}/><div><strong>Automatic notification matching</strong><p>Android notifications are matched server-side against the exact generated Order ID and amount. A successful match automatically marks the order paid and activates a linked Premium subscription. This is notification-based matching; it is not an independent bank settlement confirmation. Signed webhook events remain a separate review-only intake.</p></div></div>
  </section>;
}
