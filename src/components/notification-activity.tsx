"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { BellRing, RefreshCw, ShieldCheck } from "lucide-react";

type NotificationEvent = {
  eventId: string;
  deviceId: string;
  category: "upi" | "provider";
  packageName: string;
  postedAt: number;
  receivedAt: string;
};

export default function NotificationActivity() {
  const [events, setEvents] = useState<NotificationEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const user = auth?.currentUser;
    if (!user) return;
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/notification/events?limit=50", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load notification activity.");
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load notification activity.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return <section className="asset-section" id="notification-activity">
    <div className="asset-heading">
      <strong><BellRing size={15}/> Android notification activity</strong>
      <button type="button" className="refresh-button" onClick={() => void refresh()} disabled={busy}>
        <RefreshCw size={14} className={busy ? "spin" : ""}/> Refresh
      </button>
    </div>
    <div className="notice listener-safety">
      <ShieldCheck size={17}/>
      <div><strong>Metadata only</strong><p>Only selected app package names, event categories and timestamps appear here. Notification text and payment details are not uploaded. These events do not verify a payment.</p></div>
    </div>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {events.length === 0 && !busy
      ? <p className="empty-state">No notification events received yet. Sign in to the Android app, select apps and grant notification access.</p>
      : events.map((event) => <div className="asset-item" key={event.eventId}>
          <span>{event.packageName} · {event.category === "upi" ? "UPI app" : "Payment provider"}</span>
          <small>Posted {new Date(event.postedAt).toLocaleString()} · Received {new Date(event.receivedAt).toLocaleString()}</small>
        </div>)}
  </section>;
}
