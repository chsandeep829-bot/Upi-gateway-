"use client";

import { useState } from "react";

export default function SandboxUpiButton({ amount, orderRef }: { amount: string; orderRef: string }) {
  const [showInfo, setShowInfo] = useState(false);

  return (
    <section className="sandbox-upi-action">
      <button type="button" className="primary-button" onClick={() => setShowInfo(true)}>
        Pay by UPI App
      </button>
      <p className="sandbox-upi-caption">Test mode · external UPI app handoff is disabled</p>
      {showInfo && (
        <div className="sandbox-upi-dialog" role="dialog" aria-modal="true" aria-labelledby="sandbox-upi-title">
          <div className="sandbox-upi-dialog-card">
            <span className="sandbox-qr-kicker">UPI CHECKOUT · TEST MODE</span>
            <h2 id="sandbox-upi-title">Pay by UPI App</h2>
            <p>This is a test-mode preview. It does not open an installed UPI app, create a payment request, or transfer money.</p>
            <div className="payment-detail"><span>Amount</span><strong>₹{amount}</strong></div>
            <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong></div>
            <p className="sandbox-upi-warning">No payment was initiated. Returning from an app, a notification, or a screenshot cannot verify payment. This test order remains pending.</p>
            <button type="button" className="secondary-button" onClick={() => setShowInfo(false)}>Close</button>
          </div>
        </div>
      )}
    </section>
  );
}
