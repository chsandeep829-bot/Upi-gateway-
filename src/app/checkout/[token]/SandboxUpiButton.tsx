"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type PaymentStatus = "pending" | "paid" | "failed";
const UPI_APPS = [
  { label: "Google Pay", packageName: "com.google.android.apps.nbu.paisa.user" },
  { label: "PhonePe", packageName: "com.phonepe.app" },
  { label: "Paytm", packageName: "net.one97.paytm" },
  { label: "BHIM", packageName: "in.org.npci.upiapp" }
];

export default function SandboxUpiButton({ upiUri, upiId, amount, orderRef, token }: {
  upiUri: string; upiId: string; amount: string; orderRef: string; token: string;
}) {
  const [copied, setCopied] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [status, setStatus] = useState<PaymentStatus>("pending");
  const [providerTransactionId, setProviderTransactionId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");
  const query = useMemo(() => upiUri.split("?")[1] || "", [upiUri]);
  const statusUrl = `/api/checkout/${encodeURIComponent(token)}/status`;

  async function refreshStatus() {
    try {
      const response = await fetch(statusUrl, { cache: "no-store" });
      if (!response.ok) throw new Error("status unavailable");
      const data = await response.json() as { status?: PaymentStatus; providerTransactionId?: string | null };
      if (data.status === "paid" || data.status === "failed" || data.status === "pending") {
        setStatus(data.status);
        setProviderTransactionId(data.providerTransactionId || null);
        setStatusError("");
      }
    } catch { setStatusError("Live status is temporarily unavailable. Refresh to check again."); }
  }

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 5000);
    return () => window.clearInterval(timer);
  }, [statusUrl]);

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch { setCopied("Copy unavailable"); }
  }

  function launchApp(packageName: string) {
    // Android Chrome supports package-targeted intent URLs. If the browser remains
    // visible (for example, no matching app), fall back to the system UPI chooser.
    window.location.href = `intent://pay?${query}#Intent;scheme=upi;package=${packageName};end`;
    window.setTimeout(() => {
      if (document.visibilityState === "visible") window.location.href = upiUri;
    }, 1100);
  }

  return (
    <section className="sandbox-upi-action" aria-label="UPI payment options">
      <div style={{display:"grid",gap:10,padding:14,border:"1px solid #e5e7eb",borderRadius:12,background:"#f9fafb",marginBottom:14}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>PAY TO UPI ID</small><strong style={{fontSize:14,overflowWrap:"anywhere"}}>{upiId}</strong></div>
          <button type="button" onClick={() => void copy("UPI ID", upiId)} style={copyStyle}>Copy</button>
        </div>
        <div style={lineStyle} />
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>AMOUNT (INR)</small><strong style={{fontSize:14}}>₹{amount}</strong></div>
          <button type="button" onClick={() => void copy("Amount", Number(amount.replace(/,/g, "")).toFixed(2))} style={copyStyle}>Copy</button>
        </div>
        <div style={lineStyle} />
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>ORDER / TRANSACTION REFERENCE (tr)</small><strong style={{fontSize:14,overflowWrap:"anywhere"}}>{orderRef}</strong></div>
          <button type="button" onClick={() => void copy("Reference ID", orderRef)} style={copyStyle}>Copy</button>
        </div>
      </div>
      <a className="primary-button" href={upiUri} aria-label="Open system UPI app chooser">Pay by UPI · Choose app</a>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,marginTop:10}}>
        {UPI_APPS.map(app => <button key={app.packageName} type="button" onClick={() => launchApp(app.packageName)} style={appStyle}>Open {app.label}</button>)}
      </div>
      <button type="button" onClick={() => setShowQr(value => !value)} style={{...appStyle,width:"100%",marginTop:10}}>
        {showQr ? "Hide UPI QR code" : "Show UPI QR code"}
      </button>
      {showQr && <div style={{display:"grid",justifyItems:"center",gap:9,padding:16,marginTop:12,border:"1px solid #e5e7eb",borderRadius:12,background:"#fff"}}>
        <QRCodeSVG value={upiUri} size={210} level="M" includeMargin />
        <strong style={{fontSize:12,color:"#374151"}}>Scan with any supported UPI app</strong>
        <span style={{fontSize:10,color:"#6b7280",textAlign:"center"}}>Verify the merchant name and exact amount in your UPI app before approving.</span>
      </div>}
      <p className="sandbox-upi-caption">If a specific app is unavailable, use “Choose app” or scan the QR code. Browser app discovery is limited; app-specific intents are best-effort.</p>
      <div style={{marginTop:12,padding:12,borderRadius:10,background:status === "paid" ? "#ecfdf5" : status === "failed" ? "#fef2f2" : "#eff6ff",color:status === "paid" ? "#047857" : status === "failed" ? "#b91c1c" : "#1d4ed8"}}>
        <div style={{fontSize:12,fontWeight:800}}>Payment status: {status.toUpperCase()}</div>
        <div style={{fontSize:10,lineHeight:1.5,marginTop:4}}>
          {status === "paid" ? "Verified payment confirmation received from the configured provider." :
           status === "failed" ? "The provider reported a failed payment. Contact the merchant if money was debited." :
           "Waiting for verified confirmation. This page checks for updates automatically."}
        </div>
        {providerTransactionId && <div style={{fontSize:10,marginTop:5,overflowWrap:"anywhere"}}>Provider transaction: {providerTransactionId}</div>}
        {statusError && <div style={{fontSize:10,marginTop:5}}>{statusError}</div>}
        <button type="button" onClick={() => void refreshStatus()} style={{...copyStyle,marginTop:8}}>Check status now</button>
      </div>
      <p aria-live="polite" style={{minHeight:16,fontSize:11,color:"#2563eb",textAlign:"center",marginTop:8}}>{copied ? (copied === "Copy unavailable" ? copied : copied + " copied") : ""}</p>
    </section>
  );
}
const lineStyle = { height: 1, background: "#e5e7eb" };
const copyStyle = { border: "1px solid #d1d5db", borderRadius: 8, padding: "7px 10px", background: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" as const };
const appStyle = { border: "1px solid #d1d5db", borderRadius: 9, padding: "10px 8px", background: "#fff", color: "#1f2937", fontSize: 11, fontWeight: 700, cursor: "pointer" as const };
