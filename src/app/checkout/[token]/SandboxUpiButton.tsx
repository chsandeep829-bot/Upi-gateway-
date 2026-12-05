"use client";

import { useState } from "react";

export default function SandboxUpiButton({
  upiUri,
  upiId,
  amount,
  orderRef
}: {
  upiUri: string;
  upiId: string;
  amount: string;
  orderRef: string;
}) {
  const [copied, setCopied] = useState("");
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setCopied("Copy unavailable");
    }
  }

  return (
    <section className="sandbox-upi-action" aria-label="Direct UPI payment details">
      <div style={{display:"grid",gap:10,padding:14,border:"1px solid #e5e7eb",borderRadius:12,background:"#f9fafb",marginBottom:14}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>PAY TO UPI ID</small><strong style={{fontSize:14,overflowWrap:"anywhere"}}>{upiId}</strong></div>
          <button type="button" onClick={() => void copy("UPI ID", upiId)} style={{border:"1px solid #d1d5db",borderRadius:8,padding:"7px 10px",background:"#fff",fontSize:11,fontWeight:700}}>Copy</button>
        </div>
        <div style={{height:1,background:"#e5e7eb"}} />
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>AMOUNT (INR)</small><strong style={{fontSize:14}}>₹{amount}</strong></div>
          <button type="button" onClick={() => void copy("Amount", (Number(amount.replace(/,/g, ""))).toFixed(2))} style={{border:"1px solid #d1d5db",borderRadius:8,padding:"7px 10px",background:"#fff",fontSize:11,fontWeight:700}}>Copy</button>
        </div>
        <div style={{height:1,background:"#e5e7eb"}} />
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><small style={{display:"block",color:"#6b7280",fontSize:10}}>REFERENCE ID</small><strong style={{fontSize:14,overflowWrap:"anywhere"}}>{orderRef}</strong></div>
          <button type="button" onClick={() => void copy("Reference ID", orderRef)} style={{border:"1px solid #d1d5db",borderRadius:8,padding:"7px 10px",background:"#fff",fontSize:11,fontWeight:700}}>Copy</button>
        </div>
      </div>
      <a className="primary-button" href={upiUri} aria-label="Open UPI payment app">
        Pay by UPI app
      </a>
      <p className="sandbox-upi-caption">Your UPI app will open with the merchant UPI ID, exact amount and reference prefilled where supported. Review the details before approving.</p>
      <p aria-live="polite" style={{minHeight:16,fontSize:11,color:"#2563eb",textAlign:"center"}}>{copied ? (copied === "Copy unavailable" ? copied : copied + " copied") : ""}</p>
    </section>
  );
}
