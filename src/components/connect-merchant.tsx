"use client";

import { useEffect, useMemo, useState } from "react";
import { auth } from "@/lib/firebase";
import { CircleAlert, Store, ShieldCheck, Trash2 } from "lucide-react";

type Provider = { provider_code: string; display_name: string; status: string; updated_at: string; configured: number };
type Field = { key: string; label: string; placeholder?: string; optional?: boolean; type?: string };
type MerchantApp = { code: string; name: string; description: string; fields: Field[]; note: string };

const catalog: MerchantApp[] = [
  {
    code: "phonepe_business",
    name: "PhonePe Business",
    description: "Save the business account details shown in your PhonePe Business merchant profile.",
    fields: [
      { key: "businessName", label: "Business name" },
      { key: "merchantId", label: "Merchant ID" },
      { key: "upiId", label: "Merchant UPI ID", placeholder: "business@upi" }
    ],
    note: "Enter the Merchant ID and UPI ID shown in your PhonePe Business account. Do not enter your personal PhonePe password, UPI PIN or OTP."
  },
  {
    code: "google_pay_business",
    name: "Google Pay for Business",
    description: "Save your Google Pay for Business profile and the UPI ID linked to your business.",
    fields: [
      { key: "businessName", label: "Business name" },
      { key: "merchantId", label: "Merchant ID / Business ID" },
      { key: "upiId", label: "Business UPI ID (VPA)", placeholder: "business@upi" }
    ],
    note: "Enter the Merchant ID / Business ID and UPI ID (VPA) shown in your Google Pay for Business profile. Do not enter a UPI PIN, OTP or app password."
  },
  {
    code: "bharatpe_business",
    name: "BharatPe for Business",
    description: "Save the merchant details associated with your BharatPe for Business QR/account.",
    fields: [
      { key: "businessName", label: "Business name" },
      { key: "merchantId", label: "Merchant ID" },
      { key: "upiId", label: "Merchant UPI ID", placeholder: "business@upi" }
    ],
    note: "Enter the Merchant ID and UPI ID displayed in your BharatPe for Business account. Never enter your UPI PIN, OTP or app password."
  },
  {
    code: "paytm_business",
    name: "Paytm for Business",
    description: "Save the business identity and UPI details shown in your Paytm for Business merchant account.",
    fields: [
      { key: "businessName", label: "Business name" },
      { key: "merchantId", label: "Paytm Merchant ID" },
      { key: "upiId", label: "Merchant UPI ID", placeholder: "business@paytm" }
    ],
    note: "Use the Merchant ID and UPI ID displayed in your Paytm for Business account. Do not enter your Paytm password, UPI PIN, OTP, cookies or tokens."
  }
];

async function api<T>(method: string, body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/providers", { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Merchant details request failed.");
  return data as T;
}

export default function ConnectMerchant() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [selected, setSelected] = useState("phonepe_business");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = useMemo(() => catalog.find(item => item.code === selected) || catalog[0], [selected]);

  async function refresh() {
    const data = await api<{ providers: Provider[] }>("GET");
    setProviders(data.providers || []);
  }

  useEffect(() => {
    void refresh().catch(e => setError(e instanceof Error ? e.message : "Could not load merchant accounts."));
  }, []);

  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const credentials = Object.fromEntries(active.fields.map(field => [field.key, (values[field.key] || "").trim()]).filter(([, value]) => Boolean(value)));
      const missing = active.fields.filter(field => !field.optional && !credentials[field.key]);
      if (missing.length) throw new Error("Please complete: " + missing.map(field => field.label).join(", "));
      const upiId = credentials.upiId || "";
      if (!/^[\w.-]{2,256}@[\w.-]{2,64}$/.test(upiId)) throw new Error("Enter a valid UPI ID, such as business@upi.");
      await api("PUT", { providerCode: selected, displayName: active.name, credentials });
      setNotice("Merchant details saved securely. This records your business UPI details; it does not connect a payment gateway or independently verify payments.");
      setValues({});
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save merchant details.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(code: string) {
    if (!window.confirm("Remove these saved merchant details?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api("DELETE", { providerCode: code });
      await refresh();
      setNotice("Merchant details removed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove merchant details.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="profile-page connect-merchant-page">
    <div className="eyebrow">BUSINESS PAYMENT DETAILS</div>
    <h1>Connect Merchant</h1>
    <p>Save your PhonePe Business, Google Pay for Business, BharatPe or Paytm for Business Merchant ID and UPI ID. This is a merchant-details setup, not a payment-gateway API connection.</p>
    <div className="notice credential-safety"><ShieldCheck size={18}/><div><strong>Your business details stay protected</strong><p>Merchant details are encrypted before storage. Never enter a UPI PIN, OTP, bank password, card PIN or consumer-app login.</p></div></div>
    <div className="provider-grid">
      {catalog.map(item => <button type="button" key={item.code} className={selected === item.code ? "provider-card selected" : "provider-card"} onClick={() => { setSelected(item.code); setValues({}); setError(""); setNotice(""); }}><span>{item.name}</span><small>Merchant account</small></button>)}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong><Store size={17}/> {active.name}</strong><span>Business details</span></div>
      <p className="tool-help">{active.description}</p>
      {active.fields.map(field => <label className="field-label" key={field.key}>{field.label}{field.optional && <small> Optional</small>}<input type="text" autoComplete="off" value={values[field.key] || ""} onChange={e => setValues(current => ({ ...current, [field.key]: e.target.value }))} placeholder={field.placeholder || `Enter ${field.label}`}/></label>)}
      <p className="tool-help">{active.note}</p>
      <button className="submit-button" type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save merchant details"}</button>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {notice && <p className="tool-notice" role="status">{notice}</p>}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong>Saved merchant accounts</strong><span>{providers.length} saved</span></div>
      {providers.length === 0 ? <p className="empty-state">No merchant details saved yet.</p> : providers.map(provider => <div className="tool-row" key={provider.provider_code}><div><strong>{provider.display_name}</strong><p>{provider.status.toUpperCase()} · {provider.configured ? "Details saved" : "No details"} · Updated {new Date(provider.updated_at).toLocaleDateString()}</p></div><span className="provider-pending"><CircleAlert size={14}/> {provider.status === "connected" ? "Details saved" : "Not verified"}</span><button className="danger-button" type="button" disabled={busy} onClick={() => remove(provider.provider_code)}><Trash2 size={15}/> Remove</button></div>)}
    </div>
  </section>;
}
