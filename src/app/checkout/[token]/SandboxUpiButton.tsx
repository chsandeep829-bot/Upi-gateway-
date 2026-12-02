"use client";

import { useState } from "react";

type UpiApp = "PhonePe" | "Paytm" | "BharatPe" | "Google Pay" | "BHIM";

const UPI_APPS: UpiApp[] = ["PhonePe", "Paytm", "BharatPe", "Google Pay", "BHIM"];

export default function SandboxUpiButton({
  amount,
  orderRef,
  merchantId,
  merchantName,
  upiId
}: {
  amount: string;
  orderRef: string;
  merchantId: string;
  merchantName: string;
  upiId: string;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const [selectedApp, setSelectedApp] = useState<UpiApp>("PhonePe");

  return (
    <section className="sandbox-upi-action">
      <button type="button" className="primary-button" onClick={() => setShowInfo(true)}>
        Pay by UPI
      </button>
      <p className="sandbox-upi-caption">UPI app selection · test mode</p>
      {showInfo && (
        <div className="sandbox-upi-dialog" role="dialog" aria-modal="true" aria-labelledby="sandbox-upi-title">
          <div className="sandbox-upi-dialog-card">
            <span className="sandbox-qr-kicker">UPI CHECKOUT · TEST MODE</span>
            <h2 id="sandbox-upi-title">Choose a UPI app</h2>
            <p>Select the app you would like to use. This preview does not launch an external payment app.</p>
            <div className="sandbox-upi-app-grid" role="group" aria-label="Choose UPI app">
              {UPI_APPS.map((app) => (
                <button
                  key={app}
                  type="button"
                  className={selectedApp === app ? "sandbox-upi-app selected" : "sandbox-upi-app"}
                  aria-pressed={selectedApp === app}
                  onClick={() => setSelectedApp(app)}
                >
                  <span className="sandbox-upi-app-mark">{app === "Google Pay" ? "G" : app === "PhonePe" ? "P" : app === "Paytm" ? "pay" : app === "BharatPe" ? "B" : "BHIM"}</span>
                  <span>{app}</span>
                  <small>{selectedApp === app ? "Selected" : "Select"}</small>
                </button>
              ))}
            </div>
            <div className="payment-detail"><span>Selected app</span><strong>{selectedApp}</strong></div>
            <div className="payment-detail"><span>Merchant name</span><strong>{merchantName}</strong></div>
            <div className="payment-detail"><span>Merchant ID</span><strong>{merchantId}</strong></div>
            <div className="payment-detail"><span>Merchant UPI ID</span><strong>{upiId}</strong></div>
            <div className="payment-detail"><span>Amount</span><strong>₹{amount}</strong></div>
            <div className="payment-detail"><span>Order reference</span><strong>{orderRef}</strong></div>
            <p className="sandbox-upi-warning">Test preview only: no UPI intent is launched and no money is transferred. The order remains pending. An app selection, return response, screenshot or notification is not proof of payment.</p>
            <button type="button" className="secondary-button" onClick={() => setShowInfo(false)}>Close</button>
          </div>
        </div>
      )}
    </section>
  );
}
