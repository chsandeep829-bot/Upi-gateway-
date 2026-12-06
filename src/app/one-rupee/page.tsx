"use client";

import { useState } from "react";
import { ArrowUpRight, CheckCircle2, LockKeyhole, ShieldCheck, Smartphone } from "lucide-react";

export default function OneRupeePage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function startPayment() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/public/one-rupee/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.checkoutUrl !== "string") {
        throw new Error(data.error || "Could not start checkout. Please try again.");
      }
      window.location.assign(data.checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100svh", background: "#f5f6fb", color: "#151b2d", padding: "28px 18px", display: "grid", placeItems: "center", fontFamily: "Arial, Helvetica, sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 440 }}>
        <header style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 26 }}>
          <span style={{ width: 40, height: 40, borderRadius: 13, display: "grid", placeItems: "center", color: "white", fontWeight: 800, background: "linear-gradient(135deg,#6558e8,#2c8edb)" }}>U</span>
          <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.4px" }}>UPI Gateway</span>
          <span style={{ marginLeft: "auto", fontSize: 11, color: "#16845b", background: "#e7f7ef", padding: "7px 10px", borderRadius: 99, fontWeight: 700 }}>LIVE CHECKOUT</span>
        </header>

        <div style={{ background: "white", border: "1px solid #e8eaf2", borderRadius: 25, padding: "28px 24px", boxShadow: "0 18px 55px rgba(26,35,75,.08)" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7, borderRadius: 99, background: "#f0efff", color: "#5a50c9", padding: "7px 11px", fontSize: 11, fontWeight: 800, letterSpacing: ".6px" }}>
            <ShieldCheck size={14} /> SECURE UPI PAYMENT
          </div>
          <h1 style={{ fontSize: 29, lineHeight: 1.16, letterSpacing: "-1.1px", margin: "20px 0 8px" }}>Make a small payment</h1>
          <p style={{ margin: 0, color: "#747b8d", fontSize: 14, lineHeight: 1.6 }}>Continue to the secure checkout and pay using your preferred UPI app.</p>

          <div style={{ marginTop: 26, borderRadius: 19, padding: "22px", background: "linear-gradient(135deg,#171e3d,#303b70)", color: "white" }}>
            <div style={{ color: "#c4c9e2", fontSize: 12, fontWeight: 600 }}>TOTAL AMOUNT</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 5, marginTop: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 600 }}>₹</span>
              <strong style={{ fontSize: 54, letterSpacing: "-2px", lineHeight: 1 }}>1</strong>
              <span style={{ color: "#c4c9e2", fontSize: 13 }}>.00</span>
            </div>
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.16)", display: "flex", justifyContent: "space-between", color: "#d7dbef", fontSize: 12 }}>
              <span>Payment method</span><strong style={{ color: "white" }}>UPI</strong>
            </div>
          </div>

          <button type="button" onClick={startPayment} disabled={loading} style={{ width: "100%", marginTop: 22, border: 0, borderRadius: 14, padding: "16px 18px", color: "white", background: loading ? "#9298b5" : "linear-gradient(100deg,#6558e8,#377fe0)", fontSize: 15, fontWeight: 800, cursor: loading ? "wait" : "pointer", display: "flex", justifyContent: "center", alignItems: "center", gap: 9 }}>
            {loading ? "Preparing secure checkout…" : "Pay ₹1.00"} {!loading && <ArrowUpRight size={18} />}
          </button>
          {error && <p role="alert" style={{ color: "#b42318", background: "#fff0ef", borderRadius: 11, padding: 12, fontSize: 13, lineHeight: 1.5 }}>{error}</p>}

          <div style={{ display: "grid", gap: 12, marginTop: 22 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#626b80", fontSize: 12 }}><Smartphone size={16} color="#6558e8" /> Opens your UPI app through hosted checkout</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#626b80", fontSize: 12 }}><LockKeyhole size={16} color="#16845b" /> Your payment details are handled by the checkout flow</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#626b80", fontSize: 12 }}><CheckCircle2 size={16} color="#16845b" /> A unique order reference is created for each attempt</div>
          </div>
        </div>
        <p style={{ textAlign: "center", color: "#9298a8", fontSize: 11, lineHeight: 1.6, margin: "18px 8px 0" }}>Payment status may remain pending until the configured notification reconciliation is received. A notification match is not independent bank verification.</p>
      </section>
    </main>
  );
}
