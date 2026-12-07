"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { getMerchantProfile, saveMerchantProfile, type MerchantProfile } from "@/lib/merchant";
import { Copy, KeyRound, RefreshCw, ShieldCheck, Smartphone, Trash2, CheckCircle2, AlertTriangle, Bell, MessageSquareText, CreditCard } from "lucide-react";

type Connection = { id: string; token_prefix: string; device_label: string; created_at: string; last_seen_at: string | null; last_notification_at: string | null };
const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/;

async function api<T>(method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/macrodroid", {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Device connection request failed.");
  return data as T;
}

export default function ConnectMerchant() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [profile, setProfile] = useState<MerchantProfile | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [upiId, setUpiId] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const upiConnected = UPI_ID_PATTERN.test(upiId.trim());
  const contactEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim());
  const deviceOnline = Boolean(connection?.last_seen_at && Date.now() - new Date(connection.last_seen_at).getTime() < 60_000);

  async function refresh() {
    const result = await api<{ connection: Connection | null }>();
    setConnection(result.connection);
  }

  useEffect(() => {
    const poll = window.setInterval(() => { void refresh().catch(() => undefined); }, 5000);
    void Promise.all([
      refresh(),
      auth?.currentUser ? getMerchantProfile(auth.currentUser.uid) : Promise.resolve(null)
    ]).then(([, saved]) => {
      setProfile(saved);
      setBusinessName(saved?.businessName || "");
      setContactName(saved?.contactName || auth?.currentUser?.displayName || "");
      setContactEmail(saved?.contactEmail || auth?.currentUser?.email || "");
      setWebsite(saved?.website || "");
      setUpiId(saved?.upiId || "");
      setMerchantName(saved?.paymentMerchantName || "");
    }).catch(e => setError(e instanceof Error ? e.message : "Could not load merchant settings."));
    return () => window.clearInterval(poll);
  }, []);

  async function saveUpi(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const normalizedBusiness = businessName.trim();
    const normalizedContact = contactName.trim();
    const normalizedEmail = contactEmail.trim();
    const normalizedWebsite = website.trim();
    const normalizedUpi = upiId.trim();
    const normalizedName = merchantName.trim();
    if (normalizedBusiness.length < 2 || normalizedBusiness.length > 100) { setError("Business name is required (2–100 characters)."); return; }
    if (normalizedContact.length < 2 || normalizedContact.length > 120) { setError("Contact name is required (2–120 characters)."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) { setError("Enter a valid contact email address."); return; }
    if (normalizedWebsite) { try { const parsed = new URL(normalizedWebsite); if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error(); } catch { setError("Website must be a valid HTTP or HTTPS URL."); return; } }
    if (!UPI_ID_PATTERN.test(normalizedUpi)) { setError("Enter a valid UPI ID, such as business@okaxis."); return; }
    if (normalizedName.length < 2 || normalizedName.length > 100) { setError("Merchant display name must contain 2–100 characters."); return; }
    setProfileBusy(true);
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const next: MerchantProfile = {
        uid: user.uid,
        businessName: normalizedBusiness,
        contactName: normalizedContact,
        contactEmail: normalizedEmail,
        website: normalizedWebsite,
        upiId: normalizedUpi,
        merchantId: profile?.merchantId || "",
        paymentMerchantName: normalizedName,
        country: "IN",
        currency: "INR",
        onboardingStatus: "profile_complete"
      };
      await saveMerchantProfile(next);
      setProfile(next);
      setNotice("UPI ID saved. New payment links will use this UPI ID and include each order reference.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your UPI ID."); }
    finally { setProfileBusy(false); }
  }

  async function createSecret() {
    setBusy(true); setError(""); setNotice(""); setSecret("");
    try {
      const result = await api<{ connection: Connection; secret: string; warning: string }>("POST", { deviceLabel: "UPI Gateway Google Pay Reader" });
      setConnection(result.connection);
      setSecret(result.secret);
      setNotice(result.warning);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create secret."); }
    finally { setBusy(false); }
  }

  async function revoke() {
    if (!window.confirm("Revoke this Android reader token? Google Pay forwarding will stop until you create and add a new token.")) return;
    setBusy(true); setError(""); setNotice(""); setSecret("");
    try { await api("DELETE"); setConnection(null); setNotice("Android reader token revoked."); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not revoke secret."); }
    finally { setBusy(false); }
  }



  return <section className="profile-page connect-merchant-page">
    <div className="eyebrow">PAYMENT ALERT CONNECTIONS</div>
    <h1>Connect Merchant</h1>
    <p>Complete the required business, contact and UPI details first. Website and Android reader Google Pay forwarding are optional.</p>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><CreditCard size={17}/> 1. Required merchant details</strong><span>{upiConnected && businessName.trim().length >= 2 && contactName.trim().length >= 2 && contactEmail.includes("@") ? "Details ready" : "Complete all required fields"}</span></div>
      <form className="profile-form" onSubmit={saveUpi}>
        <label className="field-label">Business / project name<input value={businessName} onChange={event => setBusinessName(event.target.value)} placeholder="Registered or public business name" minLength={2} maxLength={100} required /></label>
        <label className="field-label">Contact person name<input value={contactName} onChange={event => setContactName(event.target.value)} placeholder="Full name of the contact person" minLength={2} maxLength={120} required /></label>
        <label className="field-label">Contact email<input type="email" autoComplete="email" value={contactEmail} onChange={event => setContactEmail(event.target.value)} placeholder="you@example.com" maxLength={254} required /></label>
        <label className="field-label">Website (optional)<input type="url" value={website} onChange={event => setWebsite(event.target.value)} placeholder="https://example.com" /></label>
        <label className="field-label">UPI ID
          <input value={upiId} onChange={event => setUpiId(event.target.value)} placeholder="yourbusiness@okaxis" autoComplete="off" spellCheck={false} required />
        </label>
        <label className="field-label">Merchant display name
          <input value={merchantName} onChange={event => setMerchantName(event.target.value)} placeholder="Name customers see in checkout" minLength={2} maxLength={100} required />
        </label>
        <p className="tool-help">This UPI ID is used as the payment destination in generated UPI QR codes and app links. Keep it accurate and make sure it belongs to your merchant account.</p>
        <button className="submit-button" type="submit" disabled={profileBusy || businessName.trim().length < 2 || contactName.trim().length < 2 || !contactEmailValid || !UPI_ID_PATTERN.test(upiId.trim()) || merchantName.trim().length < 2}>{profileBusy ? "Saving…" : "Save UPI ID"}</button>
      </form>
      {upiConnected && <p className="tool-notice"><CheckCircle2 size={15}/> UPI destination configured: <strong>{upiId.trim()}</strong></p>}
    </div>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><Bell size={17}/> Payment routing</strong><span>UPI intent / QR</span></div>
      <p className="tool-help">Each new payment link uses the saved UPI ID, amount and merchant name. The unique order reference is included in the UPI payment request as both the transaction reference (tr) and payment note (tn).</p>
      <p className="tool-help">This is direct UPI checkout. Customers pay the UPI ID saved above; no payment-provider account is required to generate the QR or open a UPI app. Payment alerts are not proof of settlement.</p>
    </div>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><Smartphone size={17}/> 2. Google Pay connection</strong><span>{deviceOnline ? "Live · Online" : connection ? "Connected · Waiting for device" : "Not connected"}</span></div>
      <div className="notice credential-safety"><ShieldCheck size={18}/><div><strong>Private Android reader token</strong><p>Generate a token here and add it to the Android reader macro as its Bearer token. The server stores only a one-way hash and shows the token once. Never share it or include it in screenshots.</p></div></div>
      {connection ? <>
        <div className="tool-row"><div><strong>{connection.device_label}</strong><p>Secret prefix: <code>{connection.token_prefix}••••••••</code></p><p>Created {new Date(connection.created_at).toLocaleString()}</p></div><span className={deviceOnline ? "provider-connected" : "provider-pending"}><CheckCircle2 size={14}/> {deviceOnline ? "Live" : "Registered"}</span></div>
        <p className="tool-help">Device status: <strong>{deviceOnline ? "Online — request received in the last 60 seconds" : "Offline / waiting — open the Android app and test the connection"}</strong><br/>Last request: {connection.last_seen_at ? new Date(connection.last_seen_at).toLocaleString() : "No request received yet"}<br/>Last event: {connection.last_notification_at ? new Date(connection.last_notification_at).toLocaleString() : "No alert received yet"}<br/>Status refreshes automatically every 5 seconds.</p>
        <button className="danger-button" type="button" disabled={busy} onClick={revoke}><Trash2 size={15}/> Disconnect Android reader</button>
      </> : <>
        <p className="tool-help">Install <strong>Android reader</strong>, import the Google Pay UTR Reader macro, and enable Android reader Accessibility and Notification Access permissions. Generate a device token below and paste it into the macro variable <code>gpay_device_token</code>. The macro listens for Google Pay notifications, opens the notification content, reads visible transaction details through Accessibility, and posts them to this gateway. The UPI ID above is saved independently.</p>
        <button className="submit-button" type="button" disabled={busy} onClick={createSecret}><KeyRound size={16}/> {busy ? "Generating…" : "Generate Android reader token"}</button>
      </>}
      {secret && <div className="secret-once"><strong><AlertTriangle size={15}/> Copy this secret now — it cannot be displayed again</strong><code>{secret}</code><button type="button" onClick={() => navigator.clipboard.writeText(secret)}><Copy size={14}/> Copy secret</button><div className="tool-help">In Android reader, open the imported <strong>Google Pay Auto UTR Reader</strong> macro, edit the local variable <code>gpay_device_token</code>, replace <code>PASTE_DEVICE_TOKEN_HERE</code> with this token, and save the macro. Keep the token private.</div></div>}
      <div className="tool-help"><strong>Required Android automation app:</strong> <a href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noreferrer" className="inline-link">Install Android reader from Google Play</a><br/><strong>Google Pay automation macro:</strong> <a href="https://github.com/chsandeep829-bot/Upi-gateway-/releases/download/Upi/app-release.apk" target="_blank" rel="noreferrer" className="inline-link">Import Google Pay Auto UTR Reader macro</a></div><button className="refresh-button" type="button" disabled={busy} onClick={() => refresh().catch(e => setError(e instanceof Error ? e.message : "Refresh failed."))}><RefreshCw size={15}/> Refresh connection</button>
    </div>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><MessageSquareText size={17}/> Bank and payment app alerts</strong><span>Optional</span></div>
      <p className="tool-help">Android reader monitors the Google Pay notification and uses Android Accessibility to read transaction details visible on the Google Pay screen after opening the notification. It cannot read hidden/private app data or guarantee background access if Android blocks the app. Do not forward OTPs, verification codes, or unrelated personal messages.</p>
      <p className="tool-help">Forwarded Google Pay details appear in Payment Verification. The gateway must match the unique order reference and exact amount; a notification or amount alone is not independent bank-settlement proof.</p>
    </div>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
  </section>;
}
