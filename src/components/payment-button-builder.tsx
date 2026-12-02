"use client";

import { useMemo, useState } from "react";
import { auth } from "@/lib/firebase";
import { Check, Copy, MousePointerClick, ShieldCheck, Link2 } from "lucide-react";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] || char);
}

export default function PaymentButtonBuilder() {
  const [amount, setAmount] = useState("499");
  const [label, setLabel] = useState("Pay now");
  const [style, setStyle] = useState<"blue" | "purple" | "dark">("blue");
  const [copied, setCopied] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const amountNumber = Number(amount);
  const validAmount = Number.isFinite(amountNumber) && amountNumber >= 1 && amountNumber <= 1000000;
  const formattedAmount = validAmount
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amountNumber)
    : "₹—";

  const embedCode = useMemo(() => {
    if (!checkoutUrl) return "<!-- Generate a checkout link to create your live hosted-checkout button. -->";
    const safeLabel = escapeHtml(label.trim() || "Pay now");
    const safeAmount = escapeHtml(formattedAmount);
    const colors = {
      blue: "linear-gradient(110deg,#2563eb,#3b82f6)",
      purple: "linear-gradient(110deg,#6d28d9,#8b5cf6)",
      dark: "linear-gradient(110deg,#172033,#334155)"
    };
    return [
      "<!-- UPI Gateway hosted checkout button -->",
      '<a href="' + escapeHtml(checkoutUrl) + '" target="_blank" rel="noopener noreferrer"',
      '  style="display:inline-block;border:0;border-radius:10px;padding:13px 20px;color:#fff;text-decoration:none;font:600 14px system-ui;background:' + colors[style] + ';">',
      "  " + safeLabel + " · " + safeAmount,
      "</a>"
    ].join("\n");
  }, [checkoutUrl, formattedAmount, label, style]);

  async function createCheckoutButton() {
    const amountMinor = Math.round(amountNumber * 100);
    if (!validAmount || !Number.isSafeInteger(amountMinor) || amountMinor < 100) {
      setMessage("Enter an amount from ₹1 to ₹10,00,000.");
      return;
    }
    const user = auth?.currentUser;
    if (!user) {
      setMessage("Please sign in before creating a checkout button.");
      return;
    }
    setBusy(true);
    setMessage("");
    setCheckoutUrl("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/merchant/payment-links", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          description: "Payment button checkout",
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.link?.url) throw new Error(data.error || "Could not create checkout link.");
      setCheckoutUrl(data.link.url);
      setMessage("Hosted checkout button created. Each generated button uses one monthly payment-link allowance.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create checkout button.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setMessage("Clipboard access is unavailable. Select and copy the code manually.");
    }
  }

  return (
    <section className="button-builder-panel">
      <div className="button-builder-heading">
        <div>
          <div className="eyebrow">WEBSITE WIDGET STUDIO</div>
          <h2>Payment Button Builder</h2>
          <p>Create a branded button linked to your hosted UPI checkout page.</p>
        </div>
        <span className="button-builder-mark"><MousePointerClick size={19}/></span>
      </div>

      <div className="button-builder-grid">
        <div className="button-builder-controls">
          <label className="field-label">Display amount (INR)
            <input type="number" min="1" max="1000000" step="0.01" value={amount} onChange={event => { setAmount(event.target.value); setCheckoutUrl(""); }} />
          </label>
          <label className="field-label">Button label
            <input type="text" maxLength={32} value={label} onChange={event => setLabel(event.target.value)} placeholder="Pay now" />
          </label>
          <label className="field-label">Button theme
            <select value={style} onChange={event => setStyle(event.target.value as "blue" | "purple" | "dark")}>
              <option value="blue">Gateway blue</option>
              <option value="purple">Violet</option>
              <option value="dark">Midnight</option>
            </select>
          </label>
          <button className="submit-button" type="button" disabled={!validAmount || busy} onClick={createCheckoutButton}>
            <Link2 size={16}/>{busy ? "Creating checkout…" : "Generate hosted payment button"}
          </button>
        </div>

        <div className="button-builder-preview">
          <span className="button-preview-label">LIVE PREVIEW</span>
          <div className="button-preview-card">
            <span className="button-preview-brand"><span>U</span> UPI Gateway</span>
            <strong>{formattedAmount}</strong>
            <small>Hosted UPI checkout button</small>
            <button type="button" className={`gateway-demo-button ${style}`} disabled={!checkoutUrl} onClick={() => window.open(checkoutUrl, "_blank", "noopener,noreferrer")}>
              {label.trim() || "Pay now"} · {formattedAmount}
            </button>
            <span className="button-preview-caption">{checkoutUrl ? "Opens your hosted checkout" : "Generate checkout to activate"}</span>
          </div>
        </div>
      </div>

      {message && <p className="tool-notice" role="status">{message}</p>}

      <div className="button-code-heading"><div><strong>Embed snippet</strong><span>{checkoutUrl ? "Hosted checkout link · ready to embed" : "Generate a hosted checkout link first"}</span></div><button type="button" onClick={copyCode} disabled={!checkoutUrl}><Copy size={14}/>{copied ? "Copied" : "Copy code"}</button></div>
      <pre className="button-embed-code"><code>{embedCode}</code></pre>
      <div className="button-builder-safety"><ShieldCheck size={17}/><p><strong>Payment-status note.</strong> The button opens a direct UPI handoff to the merchant's configured UPI ID. This platform does not verify bank settlement; SMS/notification matches are provisional only. Each generated button consumes one of the five monthly Free-plan payment-link allowances.</p></div>
    </section>
  );
}
