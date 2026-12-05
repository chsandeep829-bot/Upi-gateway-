"use client";

import { useEffect, useState } from "react";

type Order = {
  orderId: string;
  payUrl: string;
  qrUrl: string | null;
  amountMinor: number;
  expiresAt: number | null;
};

export default function MivoPayCheckout({ token }: { token: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [status, setStatus] = useState("Starting secure UPI checkout…");
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      try {
        const response = await fetch(`/api/checkout/${encodeURIComponent(token)}/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}"
        });
        const data = await response.json() as Order & { error?: string };
        if (!response.ok) throw new Error(data.error || "Could not start payment.");
        if (!stopped) {
          setOrder(data);
          setStatus("Awaiting verified payment. Complete the payment in the secure cashier page.");
        }
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : "Could not start payment.");
      }
    };
    void start();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [token]);

  useEffect(() => {
    if (!order || paid) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await fetch(`/api/checkout/${encodeURIComponent(token)}/status`, { cache: "no-store" });
        const data = await response.json() as { status?: string; message?: string; link_status?: string };
        if (stopped) return;
        if (data.status === "PAID_PROVIDER") {
          setPaid(true);
          setStatus("Payment successful — verified by MivoPay.");
          return;
        }
        if (data.link_status === "expired" || data.status === "EXPIRED") {
          setStatus("This payment has expired. Ask the merchant for a new payment link.");
          return;
        }
        setStatus(data.message || "Awaiting payment confirmation…");
      } catch {
        if (!stopped) setStatus("Waiting for payment confirmation. This page will retry automatically.");
      }
      if (!stopped) timer = setTimeout(poll, 8000);
    };
    void poll();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [order, paid, token]);

  const amount = order ? (order.amountMinor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";
  return (
    <section className="sandbox-qr-panel" aria-live="polite">
      <div>
        <span className="sandbox-qr-kicker">SECURE UPI CHECKOUT · MIVOPAY</span>
        <h2>{paid ? "Payment successful" : "Pay securely with UPI"}</h2>
        <p>{status}</p>
      </div>
      {error && <p className="checkout-status-warning">{error}</p>}
      {order && !paid && (
        <>
          <div className="checkout-amount"><span>Exact amount (including gateway adjustment)</span><strong>₹{amount}</strong></div>
          {order.qrUrl && <div className="sandbox-qr-frame"><img src={order.qrUrl} width="188" height="188" alt="MivoPay UPI payment QR" referrerPolicy="no-referrer"/></div>}
          <a className="gateway-demo-button blue" style={{ display: "inline-block", textDecoration: "none", textAlign: "center" }} href={order.payUrl} target="_blank" rel="noopener noreferrer">Open secure MivoPay checkout</a>
          {order.expiresAt && <small>Payment link expiry: {new Date(order.expiresAt * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</small>}
        </>
      )}
      {paid && <p className="checkout-status-pill paid_provider">Verified payment</p>}
      {!order && !error && <small>Connecting securely to MivoPay…</small>}
      <small>Do not close this page until the payment status is confirmed. A return redirect or screenshot alone is not proof of payment.</small>
    </section>
  );
}
