"use client";

import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export default function DownloadableUpiQr({ value, amount }: { value: string; amount: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [error, setError] = useState("");

  function downloadQr() {
    const svg = svgRef.current;
    if (!svg) return;
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", "1024");
      clone.setAttribute("height", "1024");
      const source = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1024;
        canvas.height = 1024;
        const context = canvas.getContext("2d");
        if (!context) {
          URL.revokeObjectURL(url);
          setError("Could not create the QR image. Please try again.");
          return;
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, 1024, 1024);
        URL.revokeObjectURL(url);
        canvas.toBlob((png) => {
          if (!png) {
            setError("Could not create the QR image. Please try again.");
            return;
          }
          const downloadUrl = URL.createObjectURL(png);
          const link = document.createElement("a");
          link.href = downloadUrl;
          link.download = "upi-payment-qr.png";
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(downloadUrl);
          setError("");
        }, "image/png");
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        setError("Could not create the QR image. Please try again.");
      };
      image.src = url;
    } catch {
      setError("Could not create the QR image. Please try again.");
    }
  }

  return (
    <section className="pc-download-qr" aria-label="Download payment QR code">
      <div className="pc-download-qr-image">
        <QRCodeSVG ref={svgRef} value={value} size={220} level="Q" boostLevel includeMargin />
      </div>
      <strong>Download payment QR</strong>
      <small>Save this order's UPI QR code as a PNG image.</small>
      <button type="button" onClick={downloadQr}>Download QR Code (PNG)</button>
      {error && <small role="alert">{error}</small>}
      <style jsx>{`
        .pc-download-qr{display:flex;flex-direction:column;align-items:center;gap:9px;margin:14px 17px 0;padding:16px;border:1px solid #ffffff30;border-radius:14px;background:#ffffff0c;color:inherit;text-align:center}
        .pc-download-qr-image{padding:8px;border-radius:10px;background:#fff}
        .pc-download-qr-image svg{display:block;max-width:100%;height:auto}
        .pc-download-qr strong{font-size:12px}
        .pc-download-qr small{font-size:10px;opacity:.8;line-height:1.5}
        .pc-download-qr button{min-height:42px;padding:10px 16px;border:0;border-radius:10px;background:linear-gradient(100deg,#0878ff,#f7d54a);color:#07101c;font-size:11px;font-weight:900;cursor:pointer}
      `}</style>
    </section>
  );
}
