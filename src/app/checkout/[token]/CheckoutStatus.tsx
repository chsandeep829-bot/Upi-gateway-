"use client";

import { useEffect, useState } from "react";

type CheckoutStatus = "PENDING" | "PAID_NOTIF" | "AMBIGUOUS" | "UNMATCHED";

export default function CheckoutStatus({ token }: { token: string }) {
  const [status, setStatus] = useState<CheckoutStatus>("PENDING");
  const [linkStatus, setLinkStatus] = useState("active");
  const [message, setMessage] = useState("Checking for a matching notification…");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const poll = async () => {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/checkout/${encodeURIComponent(token)}/status`, {
          cache: "no-store",
          signal: controller.signal
        });
        if (!response.ok) throw new Error("Status check unavailable.");
        const data = await response.json() as {
          status?: CheckoutStatus;
          link_status?: string;
          message?: string;
        };
        if (stopped) return;
        if (data.status === "PAID_NOTIF" || data.status === "AMBIGUOUS" || data.status === "UNMATCHED" || data.status === "PENDING") {
          setStatus(data.status);
        }
        if (data.link_status) setLinkStatus(data.link_status);
        if (data.message) setMessage(data.message);
        setChecking(false);
        if (data.status !== "PAID_NOTIF" && data.link_status === "active") {
          timer = setTimeout(poll, 5000);
        }
      } catch {
        if (!stopped) {
          setChecking(false);
          setMessage("Status check temporarily unavailable. You can retry by refreshing this page.");
          timer = setTimeout(poll, 10000);
        }
      }
    };

    void poll();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [token]);

  const label = linkStatus !== "active" ? linkStatus : status === "PAID_NOTIF" ? "matching notification · unverified" : status.replace("_", " ").toLowerCase();
  return (
    <section className="checkout-status" aria-live="polite">
      <div className="checkout-status-heading">
        <strong>Payment status</strong>
        <span className={`checkout-status-pill ${status.toLowerCase()}`}>{label}</span>
      </div>
      <p>{message}</p>
      {checking && <small>Refreshing every 5 seconds while this link is active.</small>}
      {status === "PAID_NOTIF" && <p className="checkout-status-warning"><strong>Not paid / not verified.</strong> This notification is only a provisional match. The merchant must confirm the actual credit in their bank account or authorized provider dashboard before marking the order as paid.</p>}
    </section>
  );
}
