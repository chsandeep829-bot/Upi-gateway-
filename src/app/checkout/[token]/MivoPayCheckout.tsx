"use client";

import { useEffect, useState } from "react";

type Order = {
  orderId: string;
  payUrl: string;
  qrUrl: string | null;
  amountMinor: number;
  expiresAt: number | null;
};

type StatusPayload = {
  status?: string;
  message?: string;
  link_status?: string;
};

export default function MivoPayCheckout({ token }: { token: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [status, setStatus] = useState("Preparing your secure payment…");
  const [paid, setPaid] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function start() {
      setError("");
      setOrder(null);
      setPaid(false);
      setExpired(false);
      setStatus("Preparing your secure payment…");
      try {
        const response = await fetch(`/api/checkout/${encodeURIComponent(token)}/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          cache: "no-store",
          signal: controller.signal
        });
        const data = await response.json() as Order & { error?: string };
        if (!response.ok) throw new Error(data.error || "Could not start payment.");
        if (!data.orderId || !data.payUrl || !Number.isSafeInteger(data.amountMinor)) {
          throw new Error("The payment provider returned incomplete checkout details.");
        }
        if (active) {
          setOrder(data);
          setStatus("Scan the QR code or open the secure payment page in your UPI app.");
        }
      } catch (cause) {
        if (active && !(cause instanceof DOMException && cause.name === "AbortError")) {
          setError(cause instanceof Error ? cause.message : "Could not start payment.");
        }
      }
    }

    void start();
    return () => {
      active = false;
      controller.abort();
    };
  }, [token, attempt]);

  useEffect(() => {
    if (!order || paid || expired) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const poll = async () => {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/checkout/${encodeURIComponent(token)}/status`, {
          cache: "no-store",
          signal: controller.signal
        });
        const data = await response.json() as StatusPayload;
        if (!response.ok) throw new Error(data.message || "Status check unavailable.");
        if (!active) return;

        if (data.status === "PAID_PROVIDER") {
          setPaid(true);
          setStatus("Payment successful — confirmed by the payment provider.");
          return;
        }
        if (data.status === "EXPIRED" || data.link_status === "expired" || data.link_status === "cancelled") {
          setExpired(true);
          setStatus("This payment link has expired or is no longer active. Contact the merchant for a new link.");
          return;
        }
        setStatus(data.message || "Awaiting confirmation from the payment provider…");
      } catch (cause) {
        if (!active) return;
        setStatus(cause instanceof Error ? "Status check temporarily unavailable. Retrying automatically…" : "Waiting for payment confirmation…");
      }
      if (active) timer = setTimeout(poll, 7000);
    };

    void poll();
    return () => {
      active = false;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [order, paid, expired, token]);

  const amount = order
    ? (order.amountMinor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "";

  return (
    <section aria-live="polite" style={{border:"1px solid #e5e7eb",background:"#f9fafb",borderRadius:14,padding:16,textAlign:"center"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,marginBottom:9}}>
        <span style={{width:8,height:8,borderRadius:99,background:paid?"#16a34a":expired?"#dc2626":"#2563eb"}} />
        <span style={{fontSize:11,fontWeight:800,letterSpacing:".08em",textTransform:"uppercase",color:"#374151"}}>
          {paid ? "Payment verified" : expired ? "Link expired" : "Secure UPI payment"}
        </span>
      </div>

      {order && !paid && !expired && (
        <>
          <p style={{fontSize:11,color:"#6b7280",margin:"0 0 12px"}}>Pay the exact amount shown below</p>
          <strong style={{display:"block",fontSize:25,letterSpacing:"-.03em",color:"#111827",marginBottom:14}}>₹{amount}</strong>
          {order.qrUrl ? (
            <div style={{display:"inline-flex",padding:10,background:"#fff",border:"1px solid #e5e7eb",borderRadius:12,boxShadow:"0 2px 8px rgba(15,23,42,.05)"}}>
              <img src={order.qrUrl} width="190" height="190" alt="UPI payment QR code" referrerPolicy="no-referrer" style={{display:"block",width:190,height:190,objectFit:"contain"}} />
            </div>
          ) : (
            <p style={{fontSize:12,color:"#6b7280"}}>Use the secure payment page to complete your UPI payment.</p>
          )}
          <a href={order.payUrl} target="_blank" rel="noopener noreferrer"
            style={{display:"flex",alignItems:"center",justifyContent:"center",width:"100%",boxSizing:"border-box",marginTop:15,padding:"13px 16px",borderRadius:9,background:"#0b1221",color:"#fff",fontSize:13,fontWeight:700,textDecoration:"none"}}>
            Open UPI payment page
          </a>
          {order.expiresAt && <small style={{display:"block",fontSize:10,color:"#9ca3af",marginTop:10}}>Payment session expires: {new Date(order.expiresAt * 1000).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})} IST</small>}
        </>
      )}

      {paid && (
        <div style={{padding:"17px 8px 8px"}}>
          <div style={{width:54,height:54,borderRadius:99,background:"#dcfce7",color:"#15803d",display:"grid",placeItems:"center",fontSize:27,fontWeight:800,margin:"0 auto 12px"}}>✓</div>
          <strong style={{display:"block",fontSize:18,color:"#166534"}}>Payment successful</strong>
          <p style={{fontSize:12,color:"#4b5563",margin:"7px 0 0"}}>The provider has confirmed this payment.</p>
        </div>
      )}

      {expired && <p style={{fontSize:12,color:"#b91c1c",margin:"10px 0 0"}}>{status}</p>}
      {error && (
        <div style={{marginTop:12}}>
          <p style={{fontSize:12,color:"#b91c1c",margin:"0 0 10px"}}>{error}</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)}
            style={{border:0,borderRadius:8,padding:"10px 15px",background:"#0b1221",color:"#fff",fontSize:12,fontWeight:700}}>
            Try again
          </button>
        </div>
      )}
      {!paid && !expired && <p style={{fontSize:11,lineHeight:1.5,color:"#6b7280",margin:"13px 0 0"}}>{status}</p>}
      <p style={{fontSize:10,lineHeight:1.5,color:"#9ca3af",margin:"12px 0 0"}}>A payment is shown as successful only after an authenticated provider confirmation. A screenshot or return redirect cannot verify payment.</p>
    </section>
  );
}
