"use client";

import { QRCodeSVG } from "qrcode.react";

export default function SandboxQr({ orderRef, amountMinor }: { orderRef: string; amountMinor: number }) {
  const amount = (amountMinor / 100).toFixed(2);
  // Deliberately NOT a UPI payment URI: this QR is a sandbox test marker only.
  const payload = `UPI-GATEWAY-SANDBOX|ORDER:${orderRef}|AMOUNT:INR:${amount}`;
  return (
    <section className="sandbox-qr-panel" aria-label="Sandbox QR preview">
      <div>
        <span className="sandbox-qr-kicker">SANDBOX QR · TEST DATA ONLY</span>
        <h2>Scan test reference</h2>
        <p>This QR contains only a test order reference and amount. It cannot start a UPI payment or transfer money.</p>
      </div>
      <div className="sandbox-qr-frame">
        <QRCodeSVG value={payload} size={188} level="M" includeMargin />
      </div>
      <small>For development checks only. A real payment QR and UPI-app handoff require an authorized payment-provider integration.</small>
    </section>
  );
}
