"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type PaymentStatus = "pending" | "paid" | "failed";
type Theme = "cricket" | "purple-bloom" | "royal-gold" | "neon-shield" | "forest" | "heritage" | "cosmic" | "black-gold" | "aurora" | "festive";

const UPI_APPS = [
  { label: "Google Pay", short: "G", packageName: "com.google.android.apps.nbu.paisa.user" },
  { label: "PhonePe", short: "P", packageName: "com.phonepe.app" },
  { label: "Paytm", short: "pay", packageName: "net.one97.paytm" },
  { label: "BHIM", short: "B", packageName: "in.org.npci.upiapp" }
];

const THEME_COPY: Record<Theme, { name: string; eyebrow: string; mark: string }> = {
  cricket: { name: "Stadium Cricket", eyebrow: "MATCH DAY CHECKOUT", mark: "🏏" },
  "purple-bloom": { name: "Purple Bloom", eyebrow: "A BEAUTIFUL WAY TO PAY", mark: "✿" },
  "royal-gold": { name: "Royal Gold", eyebrow: "PRIVATE PAYMENT INVITATION", mark: "♛" },
  "neon-shield": { name: "Neon Shield", eyebrow: "SECURE PAYMENT TERMINAL", mark: "⬡" },
  forest: { name: "Forest Green", eyebrow: "NATURAL • SIMPLE • SECURE", mark: "❧" },
  heritage: { name: "Indian Heritage", eyebrow: "A ROYAL INDIAN CHECKOUT", mark: "✺" },
  cosmic: { name: "Cosmic Orbit", eyebrow: "PAYMENT IN YOUR ORBIT", mark: "✦" },
  "black-gold": { name: "Black & Gold", eyebrow: "THE LUXURY PAYMENT SUITE", mark: "♛" },
  aurora: { name: "Neon Aurora", eyebrow: "A NEW PAYMENT EXPERIENCE", mark: "〰" },
  festive: { name: "Festive Royal", eyebrow: "AN EXCLUSIVE PAYMENT MOMENT", mark: "❋" }
};

export default function SandboxUpiButton({
  theme, merchantName, description, customerName, expires,
  upiUri, upiId, amount, orderRef, token, isPremium, googlePayMcc
}: {
  theme: Theme;
  merchantName: string;
  description: string;
  customerName: string;
  expires: string;
  upiUri: string;
  upiId: string;
  amount: string;
  orderRef: string;
  token: string;
  isPremium: boolean;
  googlePayMcc: string;
}) {
  const [copied, setCopied] = useState("");
  const checkoutVisitHandled = useRef(false);

  // Allow the first checkout visit. If this same payment link is opened again
  // or refreshed in this browser, return the customer to the Overview page.
  useEffect(() => {
    if (checkoutVisitHandled.current) return;
    checkoutVisitHandled.current = true;
    try {
      const visitKey = `upi-gateway:checkout-visited:${token}`;
      if (window.localStorage.getItem(visitKey) === "1") {
        window.location.replace("/?view=overview");
        return;
      }
      window.localStorage.setItem(visitKey, "1");
    } catch {
      // If browser storage is unavailable, keep checkout usable rather than
      // blocking payment access.
    }
  }, [token]);
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  const [status, setStatus] = useState<PaymentStatus>("pending");
  const [providerTransactionId, setProviderTransactionId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");
  const [utr, setUtr] = useState("");
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrMessage, setUtrMessage] = useState("");
  const [googlePayMessage, setGooglePayMessage] = useState("");
  const [googlePayBusy, setGooglePayBusy] = useState(false);
  const [qrDownloadMessage, setQrDownloadMessage] = useState("");
  const query = useMemo(() => upiUri.split("?")[1] || "", [upiUri]);
  const androidChooserUri = useMemo(() => `intent://pay?${query}#Intent;scheme=upi;end`, [query]);
  const statusUrl = `/api/checkout/${encodeURIComponent(token)}/status`;
  const verifyUtrUrl = `/api/checkout/${encodeURIComponent(token)}/verify-utr`;
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch { setCopied("Copy unavailable"); }
  };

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
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    setIsMobile(mobile);
  }, []);

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 5000);
    return () => window.clearInterval(timer);
  }, [statusUrl]);

  useEffect(() => {
    if (!isPremium || status !== "paid") return;
    const timer = window.setTimeout(() => window.location.assign("/?view=premium"), 3000);
    return () => window.clearTimeout(timer);
  }, [isPremium, status]);

  function launchApp(packageName: string) {
    // iOS does not support Android package-targeted intent URLs. Use the
    // standard UPI URI there so the browser can hand off to a compatible app.
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      window.location.href = upiUri;
      return;
    }
    window.location.href = `intent://pay?${query}#Intent;scheme=upi;package=${packageName};end`;
    window.setTimeout(() => {
      if (document.visibilityState === "visible") window.location.href = upiUri;
    }, 1100);
  }

  const orderCard = (className = "") => (
    <section className={`pc-order ${className}`}>
      <div className="pc-order-kicker">ORDER SUMMARY</div>
      <div className="pc-merchant">{merchantName}</div>
      <div className="pc-amount"><span>₹</span>{amount}</div>
      {description && <div className="pc-detail"><span>For</span><strong>{description}</strong></div>}
      {customerName && <div className="pc-detail"><span>Customer</span><strong>{customerName}</strong></div>}
      <div className="pc-detail"><span>UPI ID</span><strong>{upiId}</strong><button type="button" onClick={() => void copy("UPI ID", upiId)} aria-label="Copy UPI ID">Copy</button></div>
      <div className="pc-detail"><span>Order ID</span><strong>{orderRef}</strong><button type="button" onClick={() => void copy("Order ID", orderRef)} aria-label="Copy order ID">Copy</button></div>
      <div className="pc-detail"><span>Expires (IST)</span><strong>{expires}</strong></div>
    </section>
  );

  const appGrid = (mode: "tiles" | "pills" | "compact" = "tiles") => (
    isMobile === false ? null : <section className={`pc-apps pc-apps-${mode}`} aria-label="Choose a UPI app">
      <div className="pc-section-label">CHOOSE YOUR UPI APP</div>
      <div className="pc-app-list">
        {UPI_APPS.map(app => (
          <button key={app.packageName} type="button" onClick={() => launchApp(app.packageName)} className="pc-app">
            <span className="pc-app-mark">{app.short}</span><span>{app.label}</span>
          </button>
        ))}
      </div>
    </section>
  );

  async function downloadQrCode() {
    setQrDownloadMessage("");
    const svg = document.querySelector(".pc-qr-frame svg") as SVGSVGElement | null;
    if (!svg) {
      setQrDownloadMessage("QR code is not available. Please refresh and try again.");
      return;
    }

    let objectUrl = "";
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const viewBox = clone.getAttribute("viewBox") || "0 0 256 256";
      const [, , widthText, heightText] = viewBox.split(/[ ,]+/);
      const width = Math.max(256, Number(widthText) || 256);
      const height = Math.max(256, Number(heightText) || 256);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(width));
      clone.setAttribute("height", String(height));
      const svgBlob = new Blob([new XMLSerializer().serializeToString(clone)], {
        type: "image/svg+xml;charset=utf-8"
      });
      objectUrl = URL.createObjectURL(svgBlob);

      const image = new Image();
      image.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("QR image could not be prepared"));
        image.src = objectUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = width * 3;
      canvas.height = height * 3;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image export is unavailable in this browser");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png");
      });
      const pngUrl = URL.createObjectURL(pngBlob);
      const link = document.createElement("a");
      const safeOrderRef = orderRef.replace(/[^A-Za-z0-9_-]/g, "_") || "payment";
      link.href = pngUrl;
      link.download = `upi-payment-${safeOrderRef}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
      setQrDownloadMessage("Payment QR downloaded as PNG.");
    } catch {
      setQrDownloadMessage("Could not download the QR code. Please try another browser.");
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  const qrPanel = (shape: "square" | "orb" | "ticket" = "square") => (
    <section className={`pc-qr pc-qr-${shape}`}>
      <div className="pc-section-label">SCAN & PAY WITH ANY UPI APP</div>
      <div className="pc-qr-frame"><QRCodeSVG value={upiUri} size={256} level="Q" boostLevel includeMargin title={`UPI payment QR for ₹${amount}`} /></div>
      <strong>Scan to pay ₹{amount}</strong>
      <button type="button" className="pc-qr-download" onClick={() => void downloadQrCode()}>
        <span aria-hidden="true">↓</span> Download QR Code (PNG)
      </button>
      {qrDownloadMessage && <small className="pc-qr-download-message" role="status">{qrDownloadMessage}</small>}
      <small className="pc-paying-to">Paying to UPI ID: <strong>{upiId}</strong></small>
      <small>Confirm this UPI ID, merchant name and amount in your UPI app before approving.</small>
    </section>
  );

  async function launchGooglePayWeb() {
    if (!/^\d{4}$/.test(googlePayMcc)) {
      setGooglePayMessage("Google Pay web payments are not configured for this merchant yet.");
      return;
    }
    if (typeof PaymentRequest === "undefined") {
      setGooglePayMessage("Google Pay web checkout is supported in compatible Android Chrome. Please use another UPI option below.");
      return;
    }
    setGooglePayBusy(true);
    setGooglePayMessage("Opening Google Pay…");
    try {
      const request = new PaymentRequest(
        [{
          supportedMethods: "https://tez.google.com/pay",
          data: {
            pa: upiId,
            pn: merchantName,
            mc: googlePayMcc,
            tr: orderRef,
            url: window.location.href,
            tn: `Order ${orderRef}`.slice(0, 80)
          }
        }],
        {
          total: {
            label: `Payment to ${merchantName}`,
            amount: { currency: "INR", value: Number(amount.replace(/,/g, "")).toFixed(2) }
          }
        }
      );
      const response = await request.show();
      await response.complete("success");
      setGooglePayMessage("Google Pay returned a payment response. This does not confirm bank receipt. Enter the UTR below so the gateway can verify the exact payment.");
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      setGooglePayMessage(name === "AbortError" ? "Payment was cancelled." : "Google Pay could not start. Please use another UPI option below.");
    } finally {
      setGooglePayBusy(false);
    }
  }

  const googlePayWebButton = isMobile === false ? null : (
    <section className="pc-google-pay-web">
      <button type="button" onClick={() => void launchGooglePayWeb()} disabled={googlePayBusy || status !== "pending"}>
        {googlePayBusy ? "Opening Google Pay…" : "Pay with Google Pay (Web)"}
      </button>
      {googlePayMessage && <small role="status">{googlePayMessage}</small>}
      <small>For compatible Android Chrome browsers. Payment is not marked complete until the UTR is verified.</small>
    </section>
  );

  function launchPreferredPayment() {
    // Hand off the server-generated UPI payment to Android's app chooser.
    // The chooser URI preserves the payee, amount and order reference already
    // embedded in upiUri. Opening an app is never treated as proof of payment.
    if (/Android/i.test(navigator.userAgent)) {
      window.location.href = androidChooserUri;
      // Some browsers cannot resolve intent:// links. Fall back to the
      // standard UPI URI while the checkout is still visible.
      window.setTimeout(() => {
        if (document.visibilityState === "visible") {
          window.location.href = upiUri;
        }
      }, 1200);
      return;
    }

    // iOS and other mobile browsers receive the standard UPI URI.
    window.location.href = upiUri;
  }

  const payButton = (label = "Pay securely with UPI") => (
    isMobile === false ? null : <button className="pc-pay-button" type="button" onClick={launchPreferredPayment} aria-label="Choose any installed UPI app to pay">
      <span>↗</span>{label === "Pay securely with UPI" ? "Make payment" : label}<span aria-hidden="true">→</span>
    </button>
  );

  const details = () => (
    <section className="pc-copy-details">
      <div className="pc-section-label">PAYMENT DETAILS</div>
      <div className="pc-detail"><span>UPI ID</span><strong>{upiId}</strong><button type="button" onClick={() => void copy("UPI ID", upiId)}>Copy</button></div>
      <div className="pc-detail"><span>Amount</span><strong>₹{amount}</strong><button type="button" onClick={() => void copy("Amount", Number(amount.replace(/,/g, "")).toFixed(2))}>Copy</button></div>
      <div className="pc-detail"><span>Reference</span><strong>{orderRef}</strong><button type="button" onClick={() => void copy("Reference", orderRef)}>Copy</button></div>
    </section>
  );

  async function submitUtr() {
    const value = utr.trim().toUpperCase();
    if (!/^[A-Z0-9]{8,30}$/.test(value)) {
      setUtrMessage("Enter the UTR / RRN exactly as shown in your UPI app.");
      return;
    }
    setUtrSubmitting(true);
    setUtrMessage("Checking payment, please wait…");
    const deadline = Date.now() + 2 * 60 * 1000;
    try {
      while (Date.now() < deadline) {
        try {
          const response = await fetch(verifyUtrUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ utr: value }),
            cache: "no-store"
          });
          const data = await response.json().catch(() => ({})) as { verified?: boolean; status?: string };
          if (response.ok && data.verified && data.status === "paid") {
            setStatus("paid");
            setUtrMessage("Payment successful.");
            await refreshStatus();
            return;
          }
        } catch {
          // Temporary network/device delays are retried automatically.
        }
        await refreshStatus();
        if (Date.now() >= deadline) break;
        await new Promise(resolve => window.setTimeout(resolve, 5000));
      }
      const finalResponse = await fetch(statusUrl, { cache: "no-store" }).catch(() => null);
      if (finalResponse?.ok) {
        const finalData = await finalResponse.json().catch(() => ({})) as { status?: PaymentStatus };
        if (finalData.status === "paid") {
          setStatus("paid");
          setUtrMessage("Payment successful.");
          return;
        }
      }
      setUtrMessage("Payment not completed. Please check the UTR you entered.");
    } finally {
      setUtrSubmitting(false);
    }
  }

  const utrPanel = () => (
    <section className="pc-utr-panel" aria-live="polite">
      <div className="pc-section-label">ALREADY PAID? VERIFY YOUR PAYMENT</div>
      <p>After paying, open your UPI app's transaction details and enter the UTR / RRN shown for this successful payment.</p>
      <label htmlFor="pc-payment-utr">UTR / RRN</label>
      <input
        id="pc-payment-utr"
        type="text"
        inputMode="text"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={30}
        placeholder="Enter UTR / RRN"
        value={utr}
        onChange={event => setUtr(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30))}
        disabled={utrSubmitting || status !== "pending"}
      />
      <button type="button" onClick={() => void submitUtr()} disabled={utrSubmitting || status !== "pending" || utr.trim().length < 8}>
        {utrSubmitting ? "Checking payment…" : "Verify payment"}
      </button>
      {utrMessage && <small role="status">{utrMessage}</small>}
      <small>We compare your UTR with a successful UPI transaction captured by the merchant's connected Android device and check the exact order amount. Do not enter your UPI PIN or OTP here.</small>
    </section>
  );

  const statusPanel = () => (
    <section className={`pc-status status-${status}`} aria-live="polite">
      <div className="pc-status-title">Payment status · {status.toUpperCase()}</div>
      <p>{status === "paid" ? "The gateway matched this payment to a successful UPI transaction notification captured by the merchant's connected Android device and checked the exact order reference and amount. This is notification-based matching, not independent bank settlement confirmation." :
        status === "failed" ? "This checkout has a failed status. If money was debited, check your bank or UPI app and contact the merchant." :
        "Payment is pending. The gateway will automatically accept this order when the connected Google Pay notification contains the exact MBG order reference, amount and a unique transaction reference."}</p>
      {providerTransactionId && <small>Provider transaction: {providerTransactionId}</small>}
      {statusError && <small>{statusError}</small>}
      <button type="button" onClick={() => void refreshStatus()}>Check status now</button>
    </section>
  );

  const safeNote = <p className="pc-safe-note">🔒 Never share your UPI PIN or OTP. Enter your PIN only inside your trusted UPI app. Opening an app or scanning a QR does not confirm payment; check your bank account to confirm receipt. Opening a UPI app or scanning the QR does not confirm payment.</p>;

  function renderLayout() {
    switch (theme) {
      case "cricket":
        return <><header className="pc-hero pc-cricket-hero"><div className="pc-brand"><span>🏏</span> UPI GATEWAY <b>SECURE</b></div><div className="pc-hero-copy"><small>LIVE MATCH CHECKOUT</small><h1>Make your payment count.</h1><p>{merchantName}</p></div><div className="pc-score-strip"><span>ORDER VALUE</span><strong>₹{amount}</strong><span>INR · SECURE UPI</span></div></header><div className="pc-layout-grid">{orderCard("pc-order-score")}<div className="pc-pay-column">{qrPanel("square")}{appGrid("compact")}{payButton("Make payment")}</div></div></>;
      case "purple-bloom":
        return <><header className="pc-hero pc-purple-hero"><div className="pc-brand">✿ PURPLE BLOOM <b>SECURE CHECKOUT</b></div><div className="pc-flower">✿</div><h1>A graceful way to pay</h1><p>Complete your payment to <strong>{merchantName}</strong></p></header><div className="pc-purple-body">{qrPanel("orb")}{payButton("Make payment")}{orderCard()}{appGrid("tiles")}</div></>;
      case "royal-gold":
        return <><header className="pc-hero pc-gold-hero"><div className="pc-brand">♛ THE ROYAL PAYMENT HOUSE <b>PRIVATE & SECURE</b></div><div className="pc-crown">♛</div><h1>Royal Checkout</h1><p>Presented by {merchantName}</p></header><div className="pc-gold-body">{orderCard("pc-gold-receipt")}{appGrid("pills")}{qrPanel("ticket")}{payButton("Make payment")}</div></>;
      case "neon-shield":
        return <><header className="pc-hero pc-neon-hero"><div className="pc-brand">⬡ NEON SHIELD <b>ENCRYPTED SESSION</b></div><div className="pc-shield">◇<span>✓</span></div><h1>Secure payment terminal</h1><p>Protected UPI handoff for {merchantName}</p></header><div className="pc-neon-body">{qrPanel("orb")}{payButton("Make payment")}{appGrid("tiles")}{orderCard()}{details()}</div></>;
      case "forest":
        return <><header className="pc-hero pc-forest-hero"><div className="pc-brand">❧ FOREST PAY <b>SAFE & SIMPLE</b></div><h1>Rooted in trust.</h1><p>A simple payment to {merchantName}</p></header><div className="pc-forest-body">{orderCard("pc-wood-card")}{qrPanel("square")}{appGrid("pills")}{payButton("Make payment")}{details()}</div></>;
      case "heritage":
        return <><header className="pc-hero pc-heritage-hero"><div className="pc-brand">✺ BHARAT · UPI GATEWAY <b>TRUSTED CHECKOUT</b></div><div className="pc-mandala">✺</div><h1>Indian Heritage</h1><p>Honouring trust with every payment</p></header><div className="pc-heritage-body">{orderCard("pc-heritage-receipt")}<div className="pc-heritage-pay">{appGrid("compact")}{qrPanel("ticket")}{payButton("Make payment")}</div></div></>;
      case "cosmic":
        return <><header className="pc-hero pc-cosmic-hero"><div className="pc-brand">✦ COSMIC ORBIT <b>PAYMENT PORTAL</b></div><h1>Your payment, in orbit.</h1><p>{merchantName} · UPI checkout</p><div className="pc-orbit-amount">₹{amount}</div></header><div className="pc-cosmic-body">{qrPanel("orb")}{payButton("Make payment")}{orderCard()}{appGrid("pills")}{details()}</div></>;
      case "black-gold":
        return <><header className="pc-hero pc-black-hero"><div className="pc-brand">♛ BLACK LABEL <b>EXCLUSIVE CHECKOUT</b></div><div className="pc-luxe-mark">✦</div><h1>Exceptional by design.</h1><p>Private payment request from {merchantName}</p></header><div className="pc-black-body">{orderCard("pc-black-ticket")}{qrPanel("ticket")}{appGrid("compact")}{payButton("Make payment")}{details()}</div></>;
      case "aurora":
        return <><header className="pc-hero pc-aurora-hero"><div className="pc-brand">〰 AURORA CHECKOUT <b>FAST · SIMPLE · SECURE</b></div><h1>Move money beautifully.</h1><p>Pay {merchantName} with your preferred UPI app</p></header><div className="pc-aurora-body"><div className="pc-aurora-top"><div className="pc-aurora-amount"><small>AMOUNT DUE</small><strong>₹{amount}</strong><span>INR · Order {orderRef}</span></div>{qrPanel("orb")}</div>{payButton("Make payment")}{appGrid("tiles")}{orderCard()}{details()}</div></>;
      case "festive":
        return <><header className="pc-hero pc-festive-hero"><div className="pc-brand">❋ FESTIVE ROYAL <b>AN EXCLUSIVE CHECKOUT</b></div><div className="pc-lotus">❋</div><h1>A special moment to pay</h1><p>Payment requested by {merchantName}</p></header><div className="pc-festive-body">{orderCard("pc-festive-receipt")}{appGrid("tiles")}{qrPanel("square")}{payButton("Make payment")}{details()}</div></>;
    }
  }

  const copyText = copied ? (copied === "Copy unavailable" ? copied : copied + " copied") : "";
  return (
    <div className={`pc-root theme-${theme}`}>
      <style>{styles}</style>
      <article className={`pc-card layout-${theme}`}>
        {status === "paid" ? (
          <section className="pc-paid-confirmation" role="status" aria-live="polite">
            <div className="pc-paid-icon">✓</div>
            <div className="pc-paid-eyebrow">PAYMENT COMPLETED</div>
            <h1>Payment received</h1>
            <strong className="pc-paid-amount">₹{amount}</strong>
            <p>This order has been marked as paid. The QR code and payment options are no longer available.</p>
            <div className="pc-paid-reference"><span>Order reference</span><strong>{orderRef}</strong></div>
            {providerTransactionId && <div className="pc-paid-reference"><span>Transaction reference</span><strong>{providerTransactionId}</strong></div>}
          </section>
        ) : renderLayout()}
        {status === "pending" && /^\d{4}$/.test(googlePayMcc) && googlePayWebButton}
        {status === "pending" && utrPanel()}
        <footer className="pc-footer"><span>🔒</span><strong>Secure UPI checkout</strong><small>Do not share your PIN or OTP</small></footer>
        {isPremium && <div className="pc-return-premium"><button type="button" onClick={() => window.location.assign("/?view=premium")}>Cancel / Return to Premium</button>{status === "paid" && <small>Returning to Premium plans…</small>}</div> }
        {statusPanel()}
        {safeNote}
        <div className="pc-copy-feedback" aria-live="polite">{copyText}</div>
      </article>
      <div className="pc-powered">Powered by UPI Gateway · INR payments</div>
    </div>
  );
}

const styles = `
.pc-paid-confirmation{display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;padding:42px 24px 36px;background:linear-gradient(145deg,#063b31,#09251f);color:#effff9}.pc-paid-icon{display:grid;place-items:center;width:76px;height:76px;border-radius:50%;background:#0f9f6e;color:white;font-size:42px;font-weight:900;box-shadow:0 0 0 9px #10b98122}.pc-paid-eyebrow{margin-top:8px;color:#6ee7b7;font-size:10px;font-weight:900;letter-spacing:2px}.pc-paid-confirmation h1{margin:0;font-size:25px}.pc-paid-amount{font-size:34px;color:#a7f3d0}.pc-paid-confirmation p{max-width:330px;margin:0;color:#c2ded4;font-size:12px;line-height:1.6}.pc-paid-reference{display:flex;justify-content:space-between;gap:14px;width:100%;max-width:360px;padding:11px 0;border-top:1px solid #ffffff25;font-size:11px}.pc-paid-reference span{color:#a9c9bd}.pc-paid-reference strong{overflow-wrap:anywhere;text-align:right}
.pc-root{--bg:#07152c;--surface:#0e2444;--surface2:#102d52;--text:#f7faff;--muted:#a9bfdc;--accent:#1e9bff;--accent2:#f5d56a;--line:#ffffff30;min-height:100vh;padding:28px 14px 36px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at top,#263b5d,#080e1b 70%);color:var(--text);font-family:Arial,Helvetica,sans-serif}
.pc-card{width:min(100%,520px);overflow:hidden;border:1px solid var(--line);border-radius:26px;background:var(--surface);box-shadow:0 28px 90px #0008}
.pc-hero{position:relative;overflow:hidden;padding:25px 25px 28px;background:linear-gradient(135deg,#061b48,#0878ff);color:#fff}
.pc-hero:after{content:"";position:absolute;width:260px;height:260px;border:1px solid #ffffff30;border-radius:50%;right:-110px;top:-130px;box-shadow:0 0 0 25px #ffffff09,0 0 0 50px #ffffff07;pointer-events:none}
.pc-brand{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:10px;font-weight:900;letter-spacing:1.5px}
.pc-brand b{font-size:8px;letter-spacing:1px;padding:6px 8px;border:1px solid #ffffff55;border-radius:99px}
.pc-hero h1{position:relative;z-index:1;margin:15px 0 7px;font-size:27px;line-height:1.1;letter-spacing:-.7px}
.pc-hero p{position:relative;z-index:1;margin:0;color:#e2edff;font-size:12px}
.pc-hero-copy{position:relative;z-index:1;margin-top:35px}
.pc-hero-copy small{font-size:9px;letter-spacing:2px;color:#d7e9ff}
.pc-score-strip{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:23px;padding:13px;border:1px solid #ffffff55;border-radius:13px;background:#031b45a8}
.pc-score-strip span{font-size:8px;letter-spacing:1px;color:#d4e5ff}.pc-score-strip strong{font-size:24px;color:#ffe17b}
.pc-layout-grid{display:grid;grid-template-columns:1fr 1fr;gap:13px;padding:17px;background:linear-gradient(145deg,#0a1d39,#0b294b)}
.pc-pay-column{display:flex;flex-direction:column;gap:12px;min-width:0}
.pc-order{padding:17px;border:1px solid var(--line);border-radius:16px;background:var(--surface2);color:var(--text)}
.pc-order-kicker,.pc-section-label{font-size:9px;font-weight:900;letter-spacing:1.3px;color:var(--accent2)}
.pc-merchant{margin-top:9px;font-size:13px;font-weight:800;overflow-wrap:anywhere}
.pc-amount{margin:9px 0 13px;font-size:29px;font-weight:900;letter-spacing:-1px;color:var(--accent2)}
.pc-amount span{font-size:17px;margin-right:3px}
.pc-detail{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:10px}
.pc-detail span{color:var(--muted);flex:0 0 auto}.pc-detail strong{max-width:68%;text-align:right;overflow-wrap:anywhere;font-size:10px}
.pc-qr{display:flex;flex-direction:column;align-items:center;gap:9px;padding:17px;border:1px solid var(--line);border-radius:17px;background:var(--surface2);text-align:center;color:var(--text)}
.pc-qr .pc-section-label{align-self:stretch;text-align:center}
.pc-qr-frame{display:grid;place-items:center;padding:9px;border-radius:12px;background:#fff;box-shadow:0 6px 20px #0004}
.pc-qr-frame svg{display:block;max-width:100%;height:auto}
.pc-qr strong{font-size:12px}.pc-qr small{max-width:270px;color:var(--muted);font-size:9px;line-height:1.5}
.pc-qr-download{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:9px 15px;border:1px solid var(--accent);border-radius:10px;background:#ffffff12;color:var(--text);font-size:10px;font-weight:900;cursor:pointer}.pc-qr-download span{font-size:16px;line-height:1}.pc-qr-download:focus-visible{outline:2px solid var(--accent2);outline-offset:3px}.pc-qr .pc-qr-download-message{color:var(--accent2);font-weight:700}
.pc-qr-orb .pc-qr-frame{border-radius:50%;padding:12px;box-shadow:0 0 0 5px #ffffff18,0 0 28px var(--accent)}
.pc-qr-ticket .pc-qr-frame{border-radius:4px;box-shadow:7px 7px 0 var(--accent2)}
.pc-apps{padding:14px;border:1px solid var(--line);border-radius:15px;background:var(--surface2)}
.pc-app-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
.pc-apps-pills .pc-app-list{grid-template-columns:repeat(4,minmax(0,1fr))}
.pc-apps-compact .pc-app-list{grid-template-columns:repeat(4,minmax(0,1fr))}
.pc-app{display:flex;min-width:0;flex-direction:column;align-items:center;gap:6px;padding:10px 5px;border:1px solid var(--line);border-radius:11px;background:#ffffff0d;color:var(--text);font-size:9px;font-weight:800;cursor:pointer}
.pc-app-mark{display:grid;place-items:center;width:31px;height:31px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#07101c;font-size:11px;font-weight:900}
.pc-apps-pills .pc-app,.pc-apps-compact .pc-app{padding:7px 2px;font-size:8px}
.pc-apps-pills .pc-app-mark,.pc-apps-compact .pc-app-mark{width:27px;height:27px}
.pc-pay-button{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:52px;padding:0 18px;border:1px solid #ffffff55;border-radius:14px;background:linear-gradient(105deg,var(--accent),var(--accent2));color:#07101c;text-decoration:none;font-size:13px;font-weight:900;box-shadow:0 8px 24px color-mix(in srgb,var(--accent) 32%,transparent)}
.pc-pay-button span:first-child{font-size:17px}.pc-pay-button span:last-child{font-size:19px}
.pc-copy-details{padding:14px;border:1px solid var(--line);border-radius:14px;background:#00000018}
.pc-copy-details .pc-detail{align-items:center}.pc-copy-details button,.pc-status button{padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:#ffffff12;color:var(--text);font-size:9px;font-weight:800;cursor:pointer}
.pc-google-pay-web{display:flex;flex-direction:column;gap:8px;margin:14px 17px 0;padding:14px;border:1px solid var(--line);border-radius:14px;background:#ffffff0c;color:var(--text)}.pc-google-pay-web button{min-height:46px;padding:10px 14px;border:0;border-radius:10px;background:linear-gradient(100deg,#4285f4,#34a853);color:#fff;font-size:12px;font-weight:900;cursor:pointer}.pc-google-pay-web button:disabled{opacity:.55;cursor:not-allowed}.pc-google-pay-web small{color:var(--muted);font-size:9px;line-height:1.5}
.pc-utr-panel{display:flex;flex-direction:column;gap:9px;margin:14px 17px 0;padding:15px;border:1px solid var(--line);border-radius:14px;background:#ffffff0c;color:var(--text)}.pc-utr-panel p{margin:0;color:var(--muted);font-size:10px;line-height:1.5}.pc-utr-panel label{font-size:10px;font-weight:800}.pc-utr-panel input{width:100%;box-sizing:border-box;padding:13px;border:1px solid var(--line);border-radius:10px;background:#00000025;color:var(--text);font-size:15px;letter-spacing:1px}.pc-utr-panel button{min-height:42px;padding:10px 14px;border:0;border-radius:10px;background:linear-gradient(100deg,var(--accent),var(--accent2));color:#07101c;font-size:11px;font-weight:900;cursor:pointer}.pc-utr-panel button:disabled{opacity:.55;cursor:not-allowed}.pc-utr-panel small{color:var(--muted);font-size:9px;line-height:1.5;overflow-wrap:anywhere}
.pc-status{margin:14px 17px 0;padding:13px;border:1px solid var(--line);border-radius:13px;background:#ffffff0c;color:var(--text)}
.pc-status-title{font-size:11px;font-weight:900}.pc-status p{margin:6px 0;color:var(--muted);font-size:10px;line-height:1.5}.pc-status small{display:block;margin-top:5px;font-size:9px;overflow-wrap:anywhere}.pc-status button{margin-top:9px}
.pc-status.status-paid{border-color:#20b98188;background:#064e3b55}.pc-status.status-failed{border-color:#ef444488;background:#7f1d1d55}
.pc-safe-note{margin:13px 18px;color:var(--muted);font-size:9px;line-height:1.6}
.pc-footer{display:flex;align-items:center;justify-content:center;gap:8px;padding:14px 16px;border-top:1px solid var(--line);background:#00000022;color:var(--text)}
.pc-footer span{font-size:13px}.pc-footer strong{font-size:10px}.pc-footer small{font-size:9px;color:var(--muted)}
.pc-return-premium{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px}.pc-return-premium button{border:1px solid var(--line);border-radius:10px;padding:10px 16px;background:#ffffff12;color:var(--text);font-size:11px;font-weight:800;cursor:pointer}.pc-return-premium small{color:var(--muted);font-size:9px}
.pc-powered{margin-top:13px;color:#9aabc4;font-size:9px;letter-spacing:1px}
.pc-copy-feedback{min-height:14px;text-align:center;color:var(--accent2);font-size:10px}
.pc-purple-hero{background:radial-gradient(circle at 50% 65%,#762e8b,#250b35 72%,#100719);text-align:center}
.pc-purple-hero .pc-brand{justify-content:center}.pc-purple-hero .pc-flower{margin:22px auto 5px;font-size:55px;color:#ffc1fa;text-shadow:0 0 28px #ff6ee7}
.pc-purple-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#1a0925,#310d42)}
.pc-purple-body .pc-qr{order:0;background:#230d32;border-color:#a34fb6}.pc-purple-body .pc-pay-button{order:1}.pc-purple-body .pc-order{order:2}.pc-purple-body .pc-apps{order:3}
.pc-gold-hero{background:linear-gradient(135deg,#fff8e9,#d7ad5b);color:#2a1b08;text-align:center}.pc-gold-hero .pc-brand{color:#4d3818}.pc-gold-hero .pc-brand b{border-color:#94702f}.pc-gold-hero p{color:#6e5426}.pc-crown{margin:16px auto 0;font-size:42px;color:#9c7428}
.pc-gold-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#fffdf7,#f4e5c5);color:#21170a}.pc-gold-body .pc-order{background:#fffaf0;border-color:#d6b66f;color:#24190a}.pc-gold-body .pc-qr,.pc-gold-body .pc-apps{background:#fff9e9;border-color:#d6b66f;color:#24190a}.pc-gold-body .pc-detail{border-color:#eadbb8}.pc-gold-body .pc-detail span,.pc-gold-body .pc-qr small{color:#806735}.pc-gold-body .pc-amount{color:#9b762d}
.pc-neon-hero{background:radial-gradient(circle at 50% 48%,#075b91,#031326 70%);text-align:center}.pc-neon-hero .pc-brand{justify-content:center}.pc-shield{position:relative;display:grid;place-items:center;width:82px;height:90px;margin:17px auto 7px;border:2px solid #00d9ff;clip-path:polygon(50% 0,94% 18%,88% 72%,50% 100%,12% 72%,6% 18%);background:#00d9ff16;color:#00d9ff;font-size:49px;filter:drop-shadow(0 0 13px #00d9ff)}.pc-shield span{position:absolute;font-size:21px}.pc-neon-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(160deg,#031b34,#061024)}.pc-neon-body .pc-qr{border-color:#00d9ff;box-shadow:0 0 22px #00d9ff22}.pc-neon-body .pc-pay-button{background:linear-gradient(100deg,#00d9ff,#1d66ff);color:#001326}
.pc-forest-hero{background:radial-gradient(ellipse at top,#5a9b45,#123b24 70%,#082414)}.pc-forest-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#f4f8e8,#dcebc9);color:#14351c}.pc-forest-body .pc-order,.pc-forest-body .pc-qr,.pc-forest-body .pc-apps{background:#f9f8e9;border-color:#a9bd8a;color:#14351c}.pc-forest-body .pc-detail{border-color:#d8e1c8}.pc-forest-body .pc-detail span,.pc-forest-body .pc-qr small{color:#587451}.pc-forest-body .pc-amount{color:#236b31}.pc-forest-body .pc-pay-button{background:linear-gradient(100deg,#0e7b35,#75b843);color:#fff}
.pc-heritage-hero{background:linear-gradient(135deg,#f8b45c,#7e2c12);color:#281207;text-align:center}.pc-heritage-hero .pc-brand{justify-content:center;color:#4c220e}.pc-heritage-hero .pc-brand b{border-color:#7d3b16}.pc-heritage-hero p{color:#61300e}.pc-mandala{margin:17px auto 0;font-size:48px;color:#ffebbd;text-shadow:0 0 22px #fff2c8}
.pc-heritage-body{display:grid;gap:12px;padding:17px;background:linear-gradient(145deg,#fff0cf,#f4d6a4);color:#46230e}.pc-heritage-body .pc-order,.pc-heritage-body .pc-qr,.pc-heritage-body .pc-apps{background:#fff4dc;border-color:#d7a45c;color:#46230e}.pc-heritage-body .pc-detail{border-color:#ecd0a0}.pc-heritage-body .pc-detail span,.pc-heritage-body .pc-qr small{color:#855a2e}.pc-heritage-pay{display:grid;gap:12px}.pc-heritage-body .pc-pay-button{background:linear-gradient(100deg,#7e2c12,#d98928);color:#fff}
.pc-cosmic-hero{background:radial-gradient(ellipse at 70% 10%,#334ac4,#0b103f 60%,#080a24);text-align:center}.pc-cosmic-hero .pc-brand{justify-content:center}.pc-orbit-amount{display:inline-block;margin-top:18px;padding:11px 23px;border:1px solid #ed77ff;border-radius:99px;background:#ffffff10;color:#ffb9fa;font-size:27px;font-weight:900;box-shadow:0 0 25px #7d48ff77}
.pc-cosmic-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#090f3a,#17104a)}.pc-cosmic-body .pc-qr{border-color:#596dff;box-shadow:0 0 28px #315cff24}.pc-cosmic-body .pc-pay-button{background:linear-gradient(100deg,#315cff,#ed77ff);color:#fff}
.pc-black-hero{background:linear-gradient(135deg,#35302a,#080808 70%);border-bottom:2px solid #d4a43d;text-align:center}.pc-black-hero .pc-brand{justify-content:center;color:#f3d98e}.pc-luxe-mark{margin:18px auto 0;font-size:43px;color:#e5ae36;text-shadow:0 0 20px #e5ae36}
.pc-black-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#191714,#080808)}.pc-black-body .pc-order,.pc-black-body .pc-qr,.pc-black-body .pc-apps{background:linear-gradient(145deg,#211d17,#100f0d);border-color:#c99b3a;color:#fff0bd}.pc-black-body .pc-detail{border-color:#ffffff20}.pc-black-body .pc-detail span,.pc-black-body .pc-qr small{color:#c8b98f}.pc-black-body .pc-amount{color:#e8c66e}.pc-black-body .pc-pay-button{background:linear-gradient(100deg,#d19a27,#ffe6a0);color:#21170a}
.pc-aurora-hero{background:linear-gradient(120deg,#071c58,#183d9e 55%,#651b9c)}.pc-aurora-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#07133b,#251052)}.pc-aurora-top{display:grid;grid-template-columns:.85fr 1.15fr;gap:10px;align-items:stretch}.pc-aurora-amount{display:flex;flex-direction:column;justify-content:center;padding:14px;border:1px solid #ffffff38;border-radius:15px;background:#ffffff10}.pc-aurora-amount small{font-size:8px;letter-spacing:1px;color:#b9caff}.pc-aurora-amount strong{margin:9px 0;font-size:23px;color:#fff}.pc-aurora-amount span{font-size:8px;color:#b9caff;overflow-wrap:anywhere}.pc-aurora-top .pc-qr{padding:10px}.pc-aurora-top .pc-qr .pc-section-label{font-size:7px}.pc-aurora-top .pc-qr-frame{padding:5px}.pc-aurora-top .pc-qr-frame svg{width:130px;height:130px}.pc-aurora-body .pc-pay-button{background:linear-gradient(100deg,#d52dff,#286bff);color:#fff}
.pc-festive-hero{background:radial-gradient(circle at 50% 0,#7c286c,#2b0b39 72%);text-align:center}.pc-festive-hero .pc-brand{justify-content:center;color:#ffe4a5}.pc-lotus{margin:17px auto 0;font-size:48px;color:#ffd05b;text-shadow:0 0 20px #ffd05b88}
.pc-festive-body{display:flex;flex-direction:column;gap:12px;padding:17px;background:linear-gradient(145deg,#2d0c39,#4a164d)}.pc-festive-body .pc-order,.pc-festive-body .pc-qr,.pc-festive-body .pc-apps{background:#3a1042;border-color:#c78c38;color:#fff1cf}.pc-festive-body .pc-detail{border-color:#ffffff25}.pc-festive-body .pc-detail span,.pc-festive-body .pc-qr small{color:#e5c3d9}.pc-festive-body .pc-amount{color:#ffd05b}.pc-festive-body .pc-pay-button{background:linear-gradient(100deg,#a72f9f,#ffd05b);color:#2d0c39}
.pc-root.theme-cricket{--accent:#0878ff;--accent2:#f7d54a;--surface:#0a1d39;--surface2:#0d2c50;--line:#74baff55}
.pc-root.theme-purple-bloom{--accent:#a12cff;--accent2:#f4b5ff;--surface:#1a0925;--surface2:#310d42;--line:#d98cff55}
.pc-root.theme-royal-gold{--accent:#d5a33a;--accent2:#21160a;--surface:#fffdf7;--surface2:#fff8e9;--line:#b88a3c77}
.pc-root.theme-neon-shield{--accent:#00d9ff;--accent2:#1d66ff;--surface:#031a35;--surface2:#062344;--line:#00d9ff66}
.pc-root.theme-forest{--accent:#42a83c;--accent2:#d4a66a;--surface:#f4f8e8;--surface2:#e6efd9;--line:#6a9c5b77}
.pc-root.theme-heritage{--accent:#ff9c34;--accent2:#f5d39a;--surface:#fff0cf;--surface2:#fff4dc;--line:#d7a45c88}
.pc-root.theme-cosmic{--accent:#315cff;--accent2:#ed77ff;--surface:#090f3a;--surface2:#17104a;--line:#7d8cff66}
.pc-root.theme-black-gold{--accent:#e5ae36;--accent2:#fff0bd;--surface:#191714;--surface2:#211d17;--line:#c99b3a88}
.pc-root.theme-aurora{--accent:#286bff;--accent2:#d52dff;--surface:#07133b;--surface2:#251052;--line:#8a7bff66}
.pc-root.theme-festive{--accent:#a72f9f;--accent2:#ffd05b;--surface:#2d0c39;--surface2:#3a1042;--line:#c78c3888}
@media(max-width:520px){.pc-root{padding:10px 8px 22px}.pc-card{border-radius:19px}.pc-hero{padding:21px 17px 23px}.pc-hero h1{font-size:24px}.pc-layout-grid{grid-template-columns:1fr;padding:12px}.pc-layout-grid .pc-order-score{order:0}.pc-layout-grid .pc-pay-column{order:1}.pc-apps-pills .pc-app-list,.pc-apps-compact .pc-app-list{grid-template-columns:repeat(4,minmax(0,1fr))}.pc-aurora-top{grid-template-columns:1fr}.pc-aurora-top .pc-qr-frame svg{width:160px;height:160px}.pc-safe-note{margin:12px}.pc-status{margin:12px}}
@media(prefers-reduced-motion:reduce){.pc-pay-button{transition:none}}
`;
