"use client";

import { useState } from "react";

export default function SandboxUpiButton({ amount, orderRef }: { amount: string; orderRef: string }) {
  const [showInfo, setShowInfo] = useState(false);

  return (
    <section className="sandbox-upi-action">
      <button type="button" className="primary-button" onClick={() => setShowInfo(true)}>
        Preview UPI payment
      </button>
      <p className="sandbox-upi-caption">Test mode · live UPI handoff is not configured</p>
      {showInfo && (
        <div className="sandbox-upi-dialog" role="dialog" aria-modal="true" aria-labelledby="sandbox-upi-title">
          <div className="sandbox-upi-dialog-card">
            <span className="sandbox-qr-kicker">UPI CHECKOUT · TEST MODE</span>
            <h2 id="sandbox-upi-title">UPI payment preview</h2>
            <p>This project has no payment-provider integration. This preview does not create a UPI transaction or open a UPI app.</p>
            <div className="payment-detail"><span>Amount</span><strong>₹{amount}</strong></div>
            <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong></div>
            <p className="sandbox-upi-warning">No payment was initiated. A UPI notification or customer screenshot is not proof of settlement.</p>
            <button type="button" className="secondary-button" onClick={() => setShowInfo(false)}>Close preview</button>
          </div>
        </div>
      )}
    </section>
  );
}
