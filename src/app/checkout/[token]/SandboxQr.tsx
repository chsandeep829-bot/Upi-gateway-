"use client";

import { QRCodeSVG } from "qrcode.react";

export default function SandboxQr({ upiUri }: { upiUri: string }) {
  return (
    <section className="sandbox-qr-panel" aria-label="UPI payment QR">
      <div>
        <span className="sandbox-qr-kicker">UPI PAYMENT QR</span>
        <h2>Scan to pay</h2>
        <p>Scan with a supported UPI app. Verify the payee name and exact amount in your UPI app before approving.</p>
      </div>
      <div className="sandbox-qr-frame">
        <QRCodeSVG value={upiUri} size={188} level="M" includeMargin />
      </div>
      <small>This QR sends payment directly to the merchant's UPI ID. It does not provide bank confirmation to this platform.</small>
    </section>
  );
}
