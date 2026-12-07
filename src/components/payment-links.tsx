"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Copy, ExternalLink, Link2, Plus, RefreshCw, Trash2 } from "lucide-react";

type PlanUsage = { name: string; monthlyLimit: number; monthlyUsed: number; monthlyRemaining: number; platformCommission: string };

type PaymentLink = {
  id: string; orderRef: string; url: string; amountMinor: number; currency: string; customerName: string;
  description: string; status: "active" | "cancelled" | "expired"; paymentStatus: "pending" | "pending_verification" | "paid" | "failed" | "expired"; expiresAt: string; createdAt: string;
};

async function api<T>(method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/payment-links", { cache: "no-store",
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Payment-link request failed.");
  return data as T;
}

function money(amountMinor: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amountMinor / 100);
}

export default function PaymentLinks() {
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [plan, setPlan] = useState<PlanUsage>({ name: "Free", monthlyLimit: 10, monthlyUsed: 0, monthlyRemaining: 10, platformCommission: "0%" });
  const [merchantUpiId, setMerchantUpiId] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [amount, setAmount] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState("24");
  const [newUrl, setNewUrl] = useState("");
  const [newOrderRef, setNewOrderRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const result = await api<{ links: PaymentLink[]; merchantUpiId?: string; merchantName?: string; plan?: PlanUsage }>();
      setMerchantUpiId(result.merchantUpiId || "");
      setMerchantName(result.merchantName || "");
      setLinks(result.links);
      if (result.plan) setPlan(result.plan);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load payment links."); }
    finally { if (showLoading) setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(false), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || Math.round(numericAmount * 100) < 100 || Math.round(numericAmount * 100) > 100000000) {
      setError("Enter an amount from ₹1 to ₹10,00,000."); return;
    }
    setBusy(true); setError(""); setNotice(""); setNewUrl(""); setNewOrderRef("");
    try {
      const expiresAt = new Date(Date.now() + Number(expiry) * 60 * 60 * 1000).toISOString();
      const result = await api<{ link: PaymentLink; mode: string; merchantUpiId?: string; merchantName?: string }>("POST", {
        amountMinor: Math.round(numericAmount * 100), customerName, description, expiresAt
      });
      setMerchantUpiId(result.merchantUpiId || merchantUpiId);
      setMerchantName(result.merchantName || merchantName);
      setNewUrl(result.link.url);
      setNewOrderRef(result.link.orderRef);
      setNotice("Payment link created. Share this URL and reference with the customer.");
      setAmount(""); setCustomerName(""); setDescription("");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create payment link."); }
    finally { setBusy(false); }
  }

  async function cancel(id: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await api("DELETE", { id });
      setNotice("Payment link cancelled.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not cancel payment link."); }
    finally { setBusy(false); }
  }

  return <section className="payment-links-panel">
    <div className="free-plan-usage"><div><span className="eyebrow">CURRENT PLAN</span><strong>Free · ₹0/month</strong><small>0% platform transaction commission</small></div><div className="free-plan-counter"><strong>{plan.monthlyUsed}/{plan.monthlyLimit}</strong><small>payment links this month</small></div><div className="free-plan-meter"><span style={{ width: `${Math.min(100, (plan.monthlyUsed / plan.monthlyLimit) * 100)}%` }} /></div></div>
    <div className="payment-links-heading"><div><div className="eyebrow">SHAREABLE CHECKOUT</div><h3>Create payment link</h3><p>Create a unique amount-specific URL for a customer. Links display your saved UPI details and expiry.</p>{merchantUpiId ? <p className="tool-notice">Payments will be sent to <strong>{merchantName || "Merchant"} · {merchantUpiId}</strong></p> : <p className="tool-error">Save your receiving UPI ID in Connect Merchant before creating a link.</p>}</div><button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={15}/><span>Refresh</span></button></div>
    <form className="payment-link-form" onSubmit={create}>
      <label className="field-label">Amount (INR)<input inputMode="decimal" type="number" min="1" max="1000000" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 499.00" required /></label>
      <label className="field-label">Customer name (optional)<input maxLength={100} value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Customer name" /></label>
      <label className="field-label payment-link-wide">Description (optional)<input maxLength={120} value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this payment for?" /></label>
      <label className="field-label">Link expiry<select value={expiry} onChange={e => setExpiry(e.target.value)}><option value="1">1 hour</option><option value="6">6 hours</option><option value="24">24 hours</option><option value="72">3 days</option><option value="168">7 days</option><option value="720">30 days</option></select></label>
      <button className="submit-button payment-link-submit" type="submit" disabled={busy || !merchantUpiId}><Plus size={16}/>{busy ? "Creating…" : "Generate payment link"}</button>
    </form>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
    {newUrl && <div className="new-payment-link"><strong>Your new payment link</strong>{newOrderRef && <code>Order reference: {newOrderRef}</code>}<code>{newUrl}</code><div><button type="button" onClick={() => navigator.clipboard.writeText(newUrl)}><Copy size={14}/> Copy link</button><a href={newUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Preview</a></div></div>}
    <div className="payment-link-list-heading"><strong><Link2 size={16}/> Recent payment links</strong><span>{links.length} links</span></div>
    {loading ? <p className="empty-state">Loading payment links…</p> : links.length === 0 ? <p className="empty-state">No payment links yet. Create your first link above.</p> : links.map(link => <article className="payment-link-row" key={link.id}>
      <div className="payment-link-row-main"><strong>{money(link.amountMinor)}</strong><span>{link.description || link.customerName || "Payment link"}</span><small>{link.customerName ? `Customer: ${link.customerName} · ` : ""}Expires {new Date(link.expiresAt).toLocaleString()}</small><small>Order reference: <code>{link.orderRef}</code></small><code>{link.url}</code></div>
      <div className="payment-link-row-actions"><span className={`payment-link-status ${link.paymentStatus === "paid" ? "paid" : link.status}`}>{link.paymentStatus === "paid" ? "paid" : link.status}</span><button type="button" title="Copy link" onClick={() => navigator.clipboard.writeText(link.url)}><Copy size={14}/></button><a href={link.url} target="_blank" rel="noreferrer" title="Open checkout link"><ExternalLink size={14}/></a>{link.status === "active" && link.paymentStatus !== "paid" && <button type="button" title="Cancel link" disabled={busy} onClick={() => void cancel(link.id)}><Trash2 size={14}/></button>}</div>
    </article>)}
    <p className="payment-link-safety">Monthly allowance counts generated payment links, not completed or bank-verified transactions. Direct UPI checkout sends funds to the merchant UPI ID; this platform does not verify settlement. This direct UPI checkout does not require a payment-provider account. A forwarded notification is only an alert; verify receipt in your bank account before fulfilling an order.</p>
  </section>;
}
