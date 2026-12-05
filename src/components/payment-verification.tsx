"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Activity, RefreshCw, ShieldAlert, Clock3 } from "lucide-react";

type ForwardedEvent = {
  id: string;
  source: string;
  app_name: string | null;
  sender: string | null;
  title: string | null;
  message: string;
  received_at: string | null;
  device_label: string | null;
  created_at: string;
};

export default function PaymentVerification() {
  const [events, setEvents] = useState<ForwardedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async (quiet = false) => {
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const response = await fetch("/api/merchant/payment-verification?limit=100", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load forwarded messages.");
      setEvents(Array.isArray(data.events) ? data.events : []);
      setLastUpdated(new Date());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return <section className="profile-page">
    <div className="eyebrow">PAYMENT OPERATIONS</div>
    <h1>Payment Verification</h1>
    <p>Live inbox of payment notifications forwarded by your connected Android Notification Forwarder app.</p>
    <div className="provider-form-card">
      <div className="tool-row">
        <div><strong><Activity size={17}/> Forwarded messages</strong><p className="tool-help">Auto-refreshes every 5 seconds · Showing latest 100</p></div>
        <button className="refresh-button" type="button" onClick={() => void refresh()}><RefreshCw size={15}/> Refresh now</button>
      </div>
      <p className="tool-help">Last refreshed: {lastUpdated ? lastUpdated.toLocaleTimeString() : "Loading…"}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {loading ? <p className="tool-help">Loading forwarded messages…</p> : events.length === 0 ? <div className="empty-state"><Clock3 size={22}/><strong>No forwarded messages yet</strong><p>Connect your Android Notification Forwarder app and send a test notification to see it here.</p></div> :
        <div className="forwarded-event-list">{events.map(event => <article className="forwarded-event" key={event.id}>
          <div className="tool-row"><strong>{event.source === "bank_sms" ? "Bank SMS" : event.app_name || "Google Pay notification"}</strong><span className="provider-pending">Unverified alert</span></div>
          {event.title && <strong>{event.title}</strong>}
          {event.sender && <p className="tool-help">Sender: {event.sender}</p>}
          <p className="forwarded-event-message">{event.message}</p>
          <div className="tool-help">{event.received_at ? new Date(event.received_at).toLocaleString() : new Date(event.created_at).toLocaleString()} {event.device_label ? `· ${event.device_label}` : ""}</div>
        </article>)}</div>}
    </div>
    <div className="notice credential-safety"><ShieldAlert size={18}/><div><strong>Alerts are not payment proof</strong><p>Forwarded notifications and SMS can be delayed, duplicated, edited, or spoofed. This screen never marks an order paid. Confirm payments through a trusted bank/provider source before fulfilling an order. OTP-like messages are discarded.</p></div></div>
  </section>;
}
