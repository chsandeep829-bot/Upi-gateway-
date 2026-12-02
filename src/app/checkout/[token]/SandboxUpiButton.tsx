"use client";

import { useState } from "react";

export default function SandboxUpiButton({ amount, orderRef }: { amount: string; orderRef: string }) {
  const [showInfo, setShowInfo] = useState(false);

  return (
    <section className="sandbox-upi-action">
      <button type="button" className="primary-button" onClick={() => setShowInfo(true)}>
        Pay with UPI <span aria-hidden="true">↗</span>
      </button>
      <p className="sandbox-upi-caption">Demo only · no UPI app will open and no money will move</p>
      {showInfo && (
        <div className="sandbox-upi-dialog" role="dialog" aria-modal="true" aria-labelledby="sandbox-upi-title">
          <div className="sandbox-upi-dialog-card">
            <span className="sandbox-qr-kicker">UPI CHECKOUT · TEST MODE</span>
            <h2 id="sandbox-upi-title">UPI handoff preview</h2>
            <p>This is a demonstration of the checkout handoff. A live UPI payment has not been created.</p>
            <div className="payment-detail"><span>Amount</span><strong>₹{amount}</strong></div>
            <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong></div>
            <p className="sandbox-upi-warning">No UPI app was opened. Do not treat this screen or a notification as proof of payment.</p>
            <button type="button" className="secondary-button" onClick={() => setShowInfo(false)}>Close preview</button>
          </div>
        </div>
      )}
    </section>
  );
}
