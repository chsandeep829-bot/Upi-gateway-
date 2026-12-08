"use client";

import { useEffect, useState } from "react";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, callback: (response: unknown) => void) => void;
    };
  }
}

type Props = {
  token: string;
  keyId: string;
  amountMinor: number;
  merchantName: string;
  customerName: string;
};

export default function RazorpayCheckoutButton({ token, keyId, amountMinor, merchantName, customerName }: Props) {
  const isLiveKey = keyId.startsWith("rzp_live_");
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (window.Razorpay) {
      setScriptReady(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    const script = existing || document.createElement("script");
    const ready = () => setScriptReady(true);
    const failed = () => setMessage("Razorpay Checkout could not load. Check your connection and retry.");
    script.addEventListener("load", ready);
    script.addEventListener("error", failed);
    if (!existing) {
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      document.body.appendChild(script);
    }
    return () => {
      script.removeEventListener("load", ready);
      script.removeEventListener("error", failed);
    };
  }, []);

  async function startCheckout() {
    if (busy || !scriptReady || !window.Razorpay || !isLiveKey) return;
    setBusy(true);
    setMessage("");
    try {
      const orderResponse = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ token })
      });
      const order = await orderResponse.json() as { key_id?: string; order_id?: string; amount?: number; currency?: string; error?: string };
      if (!orderResponse.ok || !order.order_id || !order.key_id) {
        throw new Error(order.error || "Could not create a Razorpay order.");
      }

      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "UPI Gateway",
        description: "Payment to " + merchantName,
        order_id: order.order_id,
        prefill: customerName ? { name: customerName } : {},
        theme: { color: "#2457d6" },
        modal: {
          ondismiss: () => {
            setBusy(false);
            setMessage("Checkout was closed. No payment confirmation was received.");
          }
        },
        handler: async (response: unknown) => {
          const payment = response as { razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string };
          try {
            const verifyResponse = await fetch("/api/razorpay/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              body: JSON.stringify({
                token,
                razorpay_payment_id: payment.razorpay_payment_id,
                razorpay_order_id: payment.razorpay_order_id,
                razorpay_signature: payment.razorpay_signature
              })
            });
            const result = await verifyResponse.json() as { verified?: boolean; error?: string };
            if (!verifyResponse.ok || !result.verified) throw new Error(result.error || "Payment verification failed.");
            setMessage("Payment verified successfully.");
            window.location.reload();
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Payment verification failed. Please check the order status.");
            setBusy(false);
          }
        }
      });
      checkout.on("payment.failed", (event: unknown) => {
        const failure = event as { error?: { description?: string; reason?: string } };
        setBusy(false);
        setMessage(failure.error?.description || failure.error?.reason || "Payment failed. You can retry.");
      });
      checkout.open();
    } catch (error) {
      setBusy(false);
      setMessage(error instanceof Error ? error.message : "Could not start Razorpay Checkout.");
    }
  }

  return (
    <section style={{ margin: "18px auto", width: "min(100% - 28px, 520px)", padding: 16, border: "1px solid #d7deeb", borderRadius: 16, background: "#fff", color: "#172033" }}>
      <div style={{ fontWeight: 800, marginBottom: 6 }}>Razorpay Standard Checkout</div>
      <p style={{ fontSize: 12, color: "#5b6475", margin: "0 0 12px" }}>
        Live payments are processed on the configured Razorpay platform account. Standard Checkout alone does not provide merchant-wise settlements.
      </p>
      <button type="button" onClick={() => void startCheckout()} disabled={!scriptReady || busy || !isLiveKey}
        style={{ width: "100%", minHeight: 46, border: 0, borderRadius: 10, background: "#2457d6", color: "#fff", fontWeight: 800, opacity: !scriptReady || busy ? .6 : 1 }}>
        {!isLiveKey ? "Live key required" : busy ? "Processing…" : scriptReady ? "Pay with Razorpay" : "Loading secure checkout…"}
      </button>
      {message && <p role="status" aria-live="polite" style={{ margin: "10px 0 0", fontSize: 12, color: "#344054" }}>{message}</p>}
    </section>
  );
}
