"use client";

import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type PaymentStatus = "pending" | "pending_verification" | "needs_review" | "paid" | "failed" | "expired";
type Theme = "cricket" | "purple-bloom" | "royal-gold" | "neon-shield" | "forest" | "heritage" | "cosmic" | "black-gold" | "aurora" | "festive";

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
  upiUri, qrUpiUri, upiId, amount, orderRef, token, isPremium, googlePayMcc
}: {
  theme: Theme;
  merchantName: string;
  description: string;
  customerName: string;
  expires: string;
  upiUri: string;
  qrUpiUri: string;
  upiId: string;
  amount: string;
  orderRef: string;
  token: string;
  isPremium: boolean;
  googlePayMcc: string;
}) {
  const [copied, setCopied] = useState("");
  const [isMobile, setIsMobile] = useState<boolean | null>(null);
  const [status, setStatus] = useState<PaymentStatus>("pending");
  const [providerTransactionId, setProviderTransactionId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState("");
  const [googlePayMessage, setGooglePayMessage] = useState("");
  const [googlePayBusy, setGooglePayBusy] = useState(false);
  const [qrDownloadMessage, setQrDownloadMessage] = useState("");
  const query = useMemo(() => upiUri.split("?")[1] || "", [upiUri]);
  const androidChooserUri = useMemo(() => `intent://pay?${query}#Intent;scheme=upi;end`, [query]);
  const statusUrl = `/api/checkout/${encodeURIComponent(token)}/status`;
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
      if (data.status && ["paid", "failed", "pending", "pending_verification", "needs_review", "expired"].includes(data.status)) {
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
    if (status !== "paid") return;
    // After a regular payment link is verified, return the customer to the
    // UPI Gateway home/Overview page. Premium orders retain their plans flow.
    const destination = isPremium ? "/?view=premium" : "/?view=overview";
    const timer = window.setTimeout(() => window.location.assign(destination), 3000);
    return () => window.clearTimeout(timer);
  }, [isPremium, status]);

  function launchUpiIntent(intentUrl: string) {
    // Launching a UPI app is only a handoff. The existing server-side status
    // check remains the only source used by this page to show a paid order.
    window.location.href = intentUrl;

    // If Android/browser cannot resolve the intent, keep this checkout usable
    // by falling back to the original UPI URI. If the app opened, the page is
    // normally backgrounded and this fallback is skipped.
    window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        window.location.href = upiUri;
      }
    }, 1200);
  }

  function launchApp(packageName: string) {
    // Android package targeting is best-effort; unsupported apps/browsers use
    // the same server-generated UPI URI as the universal fallback.
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      window.location.href = upiUri;
      return;
    }

    launchUpiIntent(`intent://pay?${query}#Intent;scheme=upi;package=${packageName};end`);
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
      <div className="pc-qr-frame"><QRCodeSVG value={qrUpiUri} size={256} level="Q" boostLevel includeMargin title={`UPI payment QR for ₹${amount}`} /></div>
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
      setGooglePayMessage("Google Pay returned a payment response. Keep this page open; the gateway will update automatically when it receives a matching payment notification.");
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
      <small>For compatible Android Chrome browsers. Keep this checkout open while the merchant's connected Google Pay reader checks for the payment notification.</small>
    </section>
  );

  function launchPreferredPayment() {
    // In the Android APK, call the native bridge directly. WebView does not
    // consistently route JavaScript-triggered custom-scheme navigations through
    // shouldOverrideUrlLoading on every Android/WebView version.
    const nativeBridge = (window as Window & {
      AndroidAuthBridge?: {
        launchUpiPayment?: (uri: string, payeeAddress: string, amountValue: string) => void;
      };
    }).AndroidAuthBridge;
    if (nativeBridge?.launchUpiPayment) {
      try {
        const numericAmount = Number(amount.replace(/,/g, ""));
        if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !upiId.trim()) {
          setGooglePayMessage("The checkout is missing a valid UPI ID or amount. Please ask the merchant to recreate the payment link.");
          return;
        }
        nativeBridge.launchUpiPayment(upiUri, upiId.trim(), numericAmount.toFixed(2));
      } catch {
        setGooglePayMessage("Android could not open the UPI app chooser. Please scan the QR code.");
      }
      return;
    }

    // Browser fallback outside the native Android app.
    window.location.href = upiUri;
  }

  const payButton = (label = "Pay securely with UPI") => (
    isMobile === false ? null : <button className="pc-pay-button" type="button" onClick={launchPreferredPayment} disabled={status !== "pending"} aria-label={label}>
      <span aria-hidden="true">↗</span>{label}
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

  const statusPanel = () => (
    <section className={`pc-status status-${status}`} aria-live="polite">
      <div className="pc-status-title">Payment status · {status.toUpperCase()}</div>
      <p>{status === "paid" ? "A trusted payment confirmation has been received by the gateway." :
        status === "failed" ? "This checkout has a failed status. If money was debited, check your bank or UPI app and contact the merchant." :
        status === "pending_verification" || status === "needs_review" ? "Your payment details are being reconciled. A UPI notification or submitted UTR is not final settlement proof. The merchant must confirm the payment through an authoritative provider or bank record." :
        status === "expired" ? "This payment link has expired. If you already paid, contact the merchant and share your transaction reference." :
        "Payment is pending. Opening a UPI app or scanning the QR does not confirm payment. This page updates when a trusted payment confirmation matches this order and amount."}</p>
      {providerTransactionId && <small>Provider transaction: {providerTransactionId}</small>}
      {statusError && <small>{statusError}</small>}
      <button type="button" onClick={() => void refreshStatus()}>Check status now</button>
    </section>
  );

  const safeNote = <p className="pc-safe-note">🔒 Never share your UPI PIN or OTP. Enter your PIN only inside your trusted UPI app. Opening an app or scanning a QR does not confirm payment; check your bank account to confirm receipt. Opening a UPI app or scanning the QR does not confirm payment.</p>;

  function renderLayout() {
    switch (theme) {
      case "cricket":
        return <><header className="pc-hero pc-cricket-hero"><div className="pc-brand"><span>🏏</span> UPI GATEWAY <b>SECURE</b></div><div className="pc-hero-copy"><small>LIVE MATCH CHECKOUT</small><h1>Make your payment count.</h1><p>{merchantName}</p></div><div className="pc-score-strip"><span>ORDER VALUE</span><strong>₹{amount}</strong><span>INR · SECURE UPI</span></div></header><div className="pc-layout-grid">{orderCard("pc-order-score")}<div className="pc-pay-column">{qrPanel("square")}{payButton("Make payment")}</div></div></>;
      case "purple-bloom":
        return <><header className="pc-hero pc-purple-hero"><div className="pc-brand">✿ PURPLE BLOOM <b>SECURE CHECKOUT</b></div><div className="pc-flower">✿</div><h1>A graceful way to pay</h1><p>Complete your payment to <strong>{merchantName}</strong></p></header><div className="pc-purple-body">{qrPanel("orb")}{payButton("Make payment")}{orderCard()}</div></>;
      case "royal-gold":
        return <><header className="pc-hero pc-gold-hero"><div className="pc-brand">♛ THE ROYAL PAYMENT HOUSE <b>PRIVATE & SECURE</b></div><div className="pc-crown">♛</div><h1>Royal Checkout</h1><p>Presented by {merchantName}</p></header><div className="pc-gold-body">{orderCard("pc-gold-receipt")}{qrPanel("ticket")}{payButton("Make payment")}</div></>;
      case "neon-shield":
        return <><header className="pc-hero pc-neon-hero"><div className="pc-brand">⬡ NEON SHIELD <b>ENCRYPTED SESSION</b></div><div className="pc-shield">◇<span>✓</span></div><h1>Secure payment terminal</h1><p>Protected UPI handoff for {merchantName}</p></header><div className="pc-neon-body">{qrPanel("orb")}{payButton("Make payment")}{orderCard()}{details()}</div></>;
      case "forest":
        return <><header className="pc-hero pc-forest-hero"><div className="pc-brand">❧ FOREST PAY <b>SAFE & SIMPLE</b></div><h1>Rooted in trust.</h1><p>A simple payment to {merchantName}</p></header><div className="pc-forest-body">{orderCard("pc-wood-card")}{qrPanel("square")}{payButton("Make payment")}{details()}</div></>;
      case "heritage":
        return <><header className="pc-hero pc-heritage-hero"><div className="pc-brand">✺ BHARAT · UPI GATEWAY <b>TRUSTED CHECKOUT</b></div><div className="pc-mandala">✺</div><h1>Indian Heritage</h1><p>Honouring trust with every payment</p></header><div className="pc-heritage-body">{orderCard("pc-heritage-receipt")}<div className="pc-heritage-pay">{qrPanel("ticket")}{payButton("Make payment")}</div></div></>;
      case "cosmic":
        return <><header className="pc-hero pc-cosmic-hero"><div className="pc-brand">✦ COSMIC ORBIT <b>PAYMENT PORTAL</b></div><h1>Your payment, in orbit.</h1><p>{merchantName} · UPI checkout</p><div className="pc-orbit-amount">₹{amount}</div></header><div className="pc-cosmic-body">{qrPanel("orb")}{payButton("Make payment")}{orderCard()}{details()}</div></>;
      case "black-gold":
        return <><header className="pc-hero pc-black-hero"><div className="pc-brand">♛ BLACK LABEL <b>EXCLUSIVE CHECKOUT</b></div><div className="pc-luxe-mark">✦</div><h1>Exceptional by design.</h1><p>Private payment request from {merchantName}</p></header><div className="pc-black-body">{orderCard("pc-black-ticket")}{qrPanel("ticket")}{payButton("Make payment")}{details()}</div></>;
      case "aurora":
        return <><header className="pc-hero pc-aurora-hero"><div className="pc-brand">〰 AURORA CHECKOUT <b>FAST · SIMPLE · SECURE</b></div><h1>Move money beautifully.</h1><p>Pay {merchantName} with your preferred UPI app</p></header><div className="pc-aurora-body"><div className="pc-aurora-top"><div className="pc-aurora-amount"><small>AMOUNT DUE</small><strong>₹{amount}</strong><span>INR · Order {orderRef}</span></div>{qrPanel("orb")}</div>{payButton("Make payment")}{orderCard()}{details()}</div></>;
      case "festive":
        return <><header className="pc-hero pc-festive-hero"><div className="pc-brand">❋ FESTIVE ROYAL <b>AN EXCLUSIVE CHECKOUT</b></div><div className="pc-lotus">❋</div><h1>A special moment to pay</h1><p>Payment requested by {merchantName}</p></header><div className="pc-festive-body">{orderCard("pc-festive-receipt")}{qrPanel("square")}{payButton("Make payment")}{details()}</div></>;
    }
  }

  const copyText = copied ? (copied === "Copy unavailable" ? copied : copied + " copied") : "";
  const supportMessage = [
    "Hello UPI Gateway Support,",
    "",
    "My amount was debited but my order is not confirmed. Please review this transaction.",
    "",
    "Order ID: " + orderRef,
    "Amount: INR " + Number(amount.replace(/,/g, "")).toFixed(2),
    "Merchant: " + merchantName,
    "Issue: Amount debited, order not confirmed",
    "",
    "UPI transaction reference (if available):",
    "Payment date/time (IST):",
    "",
    "I have checked my UPI app/bank account.",
    "",
    "I will not share my UPI PIN or OTP."
  ].join("\\n");
  const supportUrl = "https://wa.me/919494524588?text=" + encodeURIComponent(supportMessage);
  return (
    <div className={`pc-root theme-${theme}`}>
      <style>{styles}</style>
      <div className="pc-brandbar" aria-label="UPI Gateway secure checkout">
        <span className="pc-brandbar-mark">U</span>
        <span className="pc-brandbar-name">UPI <strong>GATEWAY</strong><small>SECURE CHECKOUT</small></span>
        <span className="pc-brandbar-trust">● SECURE UPI</span>
      </div>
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
        <footer className="pc-footer"><span>🔒</span><strong>Secure UPI checkout</strong><small>Do not share your PIN or OTP</small></footer>
        {isPremium && <div className="pc-return-premium"><button type="button" onClick={() => window.location.assign("/?view=premium")}>Cancel / Return to Premium</button>{status === "paid" && <small>Returning to Premium plans…</small>}</div> }
        {statusPanel()}
        {status !== "paid" && (
          <section className="pc-payment-support" aria-labelledby="pc-payment-support-title">
            <div className="pc-support-icon" aria-hidden="true">?</div>
            <div className="pc-support-copy">
              <strong id="pc-payment-support-title">Amount debited but order not confirmed?</strong>
              <p>Contact UPI Gateway support with this checkout's order ID and exact amount already filled in.</p>
              <a
                className="pc-support-button"
                href={supportUrl}
              >
                Contact payment support <span aria-hidden="true">↗</span>
              </a>
              <small>Never include your UPI PIN, OTP, bank password or card details.</small>
            </div>
          </section>
        )}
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
.pc-root{padding:10px 8px 22px}.pc-card{border-radius:19px}.pc-hero{padding:21px 17px 23px}.pc-hero h1{font-size:24px}.pc-layout-grid{grid-template-columns:1fr;padding:12px}.pc-layout-grid .pc-order-score{order:0}.pc-layout-grid .pc-pay-column{order:1}.pc-apps-pills .pc-app-list,.pc-apps-compact .pc-app-list{grid-template-columns:repeat(4,minmax(0,1fr))}.pc-aurora-top{grid-template-columns:1fr}.pc-aurora-top .pc-qr-frame svg{width:160px;height:160px}.pc-safe-note{margin:12px}.pc-status{margin:12px}}
@media(prefers-reduced-motion:reduce){.pc-pay-button{transition:none}}
/* ROYAL GOLD — premium light checkout */
.pc-root{
 --bg:#f4efe4;--surface:#fffdf8;--surface2:#f8f3e9;--text:#30291f;
 --muted:#7d7363;--accent:#b58a3b;--accent2:#ead8ad;--line:#e5dac7;
 background:
  radial-gradient(ellipse at 10% 0%,#ead9b766,transparent 38%),
  radial-gradient(ellipse at 95% 65%,#e7ddca88,transparent 36%),
  linear-gradient(145deg,#faf7f0,#eee7d9);
 color:var(--text);padding:clamp(14px,4vw,42px) 12px 34px;
}
.pc-card{
 border:1px solid #ddcfb3;border-radius:28px;
 background:linear-gradient(145deg,#fffefa,#f7f1e5);
 box-shadow:0 28px 80px #6a51201c,inset 0 1px #fff;
}
.pc-hero{
 background:
  radial-gradient(circle at 90% 5%,#fff9e4 0,transparent 30%),
  linear-gradient(125deg,#f5e8cb 0%,#e7d3a9 55%,#d6bd88 100%);
 color:#302719;border-bottom:1px solid #d9c394;
}
.pc-hero:after{border-color:#9b762e35;box-shadow:0 0 0 25px #fff5,0 0 0 50px #fff3}
.pc-brand{color:#5e4825}.pc-brand b{border-color:#b99b62;color:#725726;background:#fff8e8}
.pc-hero h1{color:#302719}.pc-hero p{color:#746347}
.pc-hero-copy small{color:#80632e}
.pc-score-strip{border-color:#c6a76b;background:#fff9e9;color:#5d4825}
.pc-score-strip span{color:#806a43}.pc-score-strip strong{color:#916b27}
.pc-layout-grid{background:linear-gradient(145deg,#fffdf8,#f3ecdf)}
.pc-order,.pc-qr,.pc-apps{
 background:linear-gradient(145deg,#fffefa,#f7f1e6);border-color:#e4d8c3;color:#30291f;
 box-shadow:0 10px 28px #6a51200b,inset 0 1px #fff;
}
.pc-order-kicker,.pc-section-label{color:#96702e}
.pc-merchant{color:#30291f}.pc-amount{color:#9a702b}
.pc-detail{border-color:#e9e0d1}.pc-detail span,.pc-qr small{color:#817666}
.pc-detail strong{color:#413729}
.pc-qr-frame{box-shadow:0 8px 24px #49371918;border:1px solid #eee4d3}
.pc-qr-download,.pc-copy-details button,.pc-status button{
 border-color:#d4c19a;background:#f5ecd9;color:#725522;
}
.pc-app{background:#fffdf8;border-color:#e3d7c2;color:#413729}
.pc-app-mark{background:linear-gradient(145deg,#f1dfb8,#bd9347);color:#342716}
.pc-pay-button{
 background:linear-gradient(110deg,#ead7ad,#bd9347 60%,#a77a2e);
 color:#2e2414;border:1px solid #a9823e;
 box-shadow:0 10px 25px #9b762e25;
}
.pc-copy-details,.pc-google-pay-web{
 background:#f7f1e6;border-color:#e4d8c3;color:#403729;
}
.pc-google-pay-web button{background:linear-gradient(110deg,#e6d3a7,#bd9347);color:#302719}
.pc-google-pay-web small{color:#7d7363}
.pc-status{border-color:#e1d5c0!important;background:#f8f3e9!important;color:#493d2b!important}
.pc-status p{color:#756b5b!important}
.pc-paid-confirmation{background:linear-gradient(145deg,#f5f0e3,#e7efdf);color:#2e3d2a}
.pc-paid-confirmation p{color:#61715a}
.pc-paid-reference{border-color:#d5dfca}.pc-paid-reference span{color:#6d7c64}
.pc-footer{color:#766b5a}
.pc-return-premium button{color:#80602b}
.pc-powered{color:#887d6c}
@media(max-width:600px){.pc-root{padding:10px 8px 24px}.pc-card{border-radius:21px}.pc-hero{padding:23px 18px}}

/* DARK NEON GLASS — visual theme only; checkout structure and behavior unchanged */
.pc-root{
  --bg:#0a0c16;--surface:#171b29;--surface2:#222838;--text:#f5f7ff;
  --muted:#a7afc2;--accent:#00eaf2;--accent2:#a044f2;--line:#69748b66;
  min-height:100vh;padding:22px 12px 34px;
  background:
    radial-gradient(ellipse at 85% 12%,#7c2ac633,transparent 34%),
    radial-gradient(ellipse at 12% 88%,#00d9e522,transparent 32%),
    linear-gradient(145deg,#080a13,#101321 55%,#090b15);
  color:var(--text);
}
.pc-card{
  border:1px solid #7860a0aa;border-radius:28px;
  background:linear-gradient(155deg,#1c2231f5,#111522f8 72%);
  box-shadow:0 26px 85px #0009,0 0 34px #00d9e51a,0 0 38px #9d4edd20;
}
.pc-brandbar{
  display:flex;align-items:center;gap:10px;width:min(100%,520px);
  padding:12px 18px;margin:0 0 10px;border:1px solid #4d627e88;
  border-radius:16px;background:#121827d9;color:#f6f7ff;
  box-shadow:0 0 22px #00eaf21a;
}
.pc-brandbar-mark{
  display:grid;place-items:center;width:38px;height:38px;border-radius:12px;
  background:linear-gradient(135deg,#00eaf2,#a044f2);color:#080b16;
  font-size:22px;font-weight:950;
}
.pc-brandbar-name{display:flex;flex-direction:column;font-size:15px;font-weight:700;letter-spacing:.4px}
.pc-brandbar-name strong{display:inline;color:#fff}
.pc-brandbar-name small{margin-top:2px;color:#45d9c0;font-size:8px;letter-spacing:1.4px}
.pc-brandbar-trust{margin-left:auto;padding:7px 10px;border:1px solid #168c7880;border-radius:99px;background:#0b493d55;color:#50d9ad;font-size:9px;font-weight:900;letter-spacing:.5px}
.pc-hero{
  background:
    radial-gradient(circle at 90% 5%,#9d4edd24,transparent 35%),
    linear-gradient(125deg,#202638,#151b2b 70%,#192c39);
  color:#f7f8ff;border-bottom:1px solid #ffffff20;
}
.pc-hero:after{border-color:#00eaf244;box-shadow:0 0 0 25px #9d4edd10,0 0 0 50px #00eaf208}
.pc-brand{color:#f5f7ff}.pc-brand b{border-color:#00eaf277;color:#7ceef0;background:#00eaf20d}
.pc-hero h1{color:#fff}.pc-hero p,.pc-hero-copy small{color:#b9c3d6}
.pc-score-strip{border-color:#00dce977;background:#0b1727cc;color:#fff;box-shadow:0 0 20px #00eaf21c}
.pc-score-strip span{color:#aab8ca}.pc-score-strip strong{color:#fff}
.pc-layout-grid{background:linear-gradient(145deg,#141a29,#101522)}
.pc-order,.pc-qr,.pc-apps{
  background:linear-gradient(145deg,#252d3d,#1b2231);
  border-color:#65728b88;color:#f5f7ff;
  box-shadow:0 10px 28px #0005,inset 0 1px #ffffff0b;
}
.pc-order-kicker,.pc-section-label{color:#51e7e9}
.pc-merchant,.pc-detail strong{color:#f5f7ff}
.pc-amount{color:#e8e8ff}
.pc-detail{border-color:#ffffff20}
.pc-detail span,.pc-qr small{color:#aab3c5}
.pc-qr-frame{
  padding:9px;border:1px solid #ffffff55;border-radius:12px;
  background:#fff;box-shadow:0 0 0 5px #00eaf21b,0 0 28px #00eaf233;
}
.pc-qr-orb .pc-qr-frame{box-shadow:0 0 0 5px #9d4edd22,0 0 28px #00eaf244}
.pc-qr-ticket .pc-qr-frame{box-shadow:7px 7px 0 #9d4edd}
.pc-qr-download,.pc-copy-details button,.pc-status button{
  border-color:#00dce988;background:#202a3b;color:#69e9ed;
}
.pc-app{background:#ffffff0b;border-color:#7a849966;color:#f6f7ff}
.pc-app-mark{background:linear-gradient(135deg,#00eaf2,#a044f2);color:#101321}
.pc-pay-button{
  justify-content:center;gap:12px;min-height:58px;border:1px solid #00eaf2;
  border-radius:14px;background:linear-gradient(105deg,#00dce9 0%,#258fe9 48%,#a044f2 100%);
  color:#fff;box-shadow:0 0 22px #00eaf244,0 0 30px #9d4edd2b;
}
.pc-copy-details,.pc-google-pay-web{
  background:#1b2231;border-color:#64718a88;color:#f5f7ff;
}
.pc-google-pay-web button{background:linear-gradient(100deg,#00bfc9,#8c42d8);color:#fff}
.pc-google-pay-web small{color:#aab3c5}
.pc-status{
  border:1px solid #00dce955!important;border-radius:14px;
  background:#1c2636!important;color:#f5f7ff!important;
}
.pc-status p{color:#c0c9d9!important}
.pc-paid-confirmation{background:linear-gradient(145deg,#063b31,#09251f);color:#effff9}
.pc-paid-confirmation p{color:#c2ded4}
.pc-paid-reference{border-color:#ffffff25}.pc-paid-reference span{color:#a9c9bd}
.pc-footer{border-top:1px solid #ffffff1c;color:#aab3c5}
.pc-return-premium button{color:#7ceef0}
.pc-powered{color:#8893a8}
.pc-payment-support{
  margin:14px 16px;padding:14px;border:1px solid #00dce955;border-radius:15px;
  background:linear-gradient(135deg,#1c2a3b,#241d38);color:#f5f7ff;
  box-shadow:0 0 20px #00eaf211;
}
.pc-support-copy p,.pc-support-copy small{color:#b6c0d1}
.pc-support-button{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  padding:11px 15px;border:1px solid #00dce9;border-radius:10px;
  background:linear-gradient(100deg,#00cbd7,#8944df);color:#fff;
  font-weight:800;text-decoration:none;
}
.pc-safe-note{color:#aab3c5}
.pc-copy-feedback{color:#63e9df}
@media(max-width:600px){
  .pc-root{padding:10px 8px 24px}
  .pc-card{border-radius:21px}
  .pc-hero{padding:23px 18px}
}

`;
