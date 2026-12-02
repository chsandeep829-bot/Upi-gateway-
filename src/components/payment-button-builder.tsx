"use client";

import { useMemo, useState } from "react";
import { Check, Copy, MousePointerClick, ShieldCheck } from "lucide-react";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] || char);
}

export default function PaymentButtonBuilder() {
  const [amount, setAmount] = useState("499");
  const [label, setLabel] = useState("Continue");
  const [style, setStyle] = useState<"blue" | "purple" | "dark">("blue");
  const [copied, setCopied] = useState(false);
  const [previewMessage, setPreviewMessage] = useState("");

  const amountNumber = Number(amount);
  const validAmount = Number.isFinite(amountNumber) && amountNumber >= 1 && amountNumber <= 1000000;
  const formattedAmount = validAmount
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amountNumber)
    : "₹—";

  const embedCode = useMemo(() => {
    const safeLabel = escapeHtml(label.trim() || "Continue");
    const safeAmount = escapeHtml(formattedAmount);
    const colors = {
      blue: "linear-gradient(110deg,#2563eb,#3b82f6)",
      purple: "linear-gradient(110deg,#6d28d9,#8b5cf6)",
      dark: "linear-gradient(110deg,#172033,#334155)"
    };
    return [
      '<!-- UPI Gateway demo button: preview only; no payment is initiated. -->',
      '<button type="button"',
      '  style="border:0;border-radius:10px;padding:13px 20px;color:#fff;font:600 14px system-ui;cursor:pointer;background:' + colors[style] + ';"',
      '  onclick="alert(\'Demo preview only. No payment was initiated.\')">',
      '  ' + safeLabel + ' · ' + safeAmount,
      '</button>'
    ].join("\n");
  }, [formattedAmount, label, style]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setPreviewMessage("Clipboard access is unavailable. Select and copy the code manually.");
    }
  }

  return (
    <section className="button-builder-panel">
      <div className="button-builder-heading">
        <div>
          <div className="eyebrow">WEBSITE WIDGET STUDIO</div>
          <h2>Payment Button Builder</h2>
          <p>Customise a branded button and copy its demo embed snippet.</p>
        </div>
        <span className="button-builder-mark"><MousePointerClick size={19}/></span>
      </div>

      <div className="button-builder-grid">
        <div className="button-builder-controls">
          <label className="field-label">Display amount (INR)
            <input type="number" min="1" max="1000000" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} />
          </label>
          <label className="field-label">Button label
            <input type="text" maxLength={32} value={label} onChange={event => setLabel(event.target.value)} placeholder="Continue" />
          </label>
          <label className="field-label">Button theme
            <select value={style} onChange={event => setStyle(event.target.value as "blue" | "purple" | "dark")}>
              <option value="blue">Gateway blue</option>
              <option value="purple">Violet</option>
              <option value="dark">Midnight</option>
            </select>
          </label>
          {!validAmount && <p className="tool-error" role="alert">Enter an amount between ₹1 and ₹10,00,000.</p>}
        </div>

        <div className="button-builder-preview">
          <span className="button-preview-label">LIVE PREVIEW</span>
          <div className="button-preview-card">
            <span className="button-preview-brand"><span>U</span> UPI Gateway</span>
            <strong>{formattedAmount}</strong>
            <small>Secure checkout button preview</small>
            <button type="button" className={`gateway-demo-button ${style}`} disabled={!validAmount} onClick={() => setPreviewMessage("Demo only — no payment was initiated and no order status changed.")}>
              {label.trim() || "Continue"} · {formattedAmount}
            </button>
            <span className="button-preview-caption">Preview only · no payment flow</span>
          </div>
        </div>
      </div>

      {previewMessage && <p className="tool-notice" role="status">{previewMessage}</p>}

      <div className="button-code-heading"><div><strong>Embed snippet</strong><span>Safe demo HTML · no payment URL or collection logic</span></div><button type="button" onClick={copyCode} disabled={!validAmount}><Copy size={14}/>{copied ? "Copied" : "Copy code"}</button></div>
      <pre className="button-embed-code"><code>{embedCode}</code></pre>
      <div className="button-builder-safety"><ShieldCheck size={17}/><p><strong>Demo widget only.</strong> The generated button displays a preview and a demo notice. It does not open a UPI app, collect money, verify a transaction, or mark an order as paid.</p></div>
    </section>
  );
}
