"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { getMerchantProfile, saveMerchantProfile, type MerchantProfile } from "@/lib/merchant";
import { CheckCircle2, CreditCard } from "lucide-react";

const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/;

export default function ConnectMerchant() {
  const [profile, setProfile] = useState<MerchantProfile | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [upiId, setUpiId] = useState("");
  const [merchantName, setMerchantName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const upiConnected = UPI_ID_PATTERN.test(upiId.trim());
  const contactEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim());

  useEffect(() => {
    void (async () => {
      try {
        const saved = auth?.currentUser ? await getMerchantProfile(auth.currentUser.uid) : null;
        setProfile(saved);
        setBusinessName(saved?.businessName || "");
        setContactName(saved?.contactName || auth?.currentUser?.displayName || "");
        setContactEmail(saved?.contactEmail || auth?.currentUser?.email || "");
        setWebsite(saved?.website || "");
        setUpiId(saved?.upiId || "");
        setMerchantName(saved?.paymentMerchantName || "");
      } catch (e) { setError(e instanceof Error ? e.message : "Could not load merchant settings."); }
    })();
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
    setBusy(true);
    try {
      const user = auth?.currentUser;
      if (!user) throw new Error("Please sign in again.");
      const next: MerchantProfile = {
        uid: user.uid, businessName: normalizedBusiness, contactName: normalizedContact,
        contactEmail: normalizedEmail, website: normalizedWebsite, upiId: normalizedUpi,
        merchantId: profile?.merchantId || "", paymentMerchantName: normalizedName,
        country: "IN", currency: "INR", onboardingStatus: "profile_complete"
      };
      await saveMerchantProfile(next);
      setProfile(next);
      setNotice("UPI ID saved. New payment links will use this UPI ID and include each order reference.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your UPI ID."); }
    finally { setBusy(false); }
  }

  return <section className="profile-page connect-merchant-page">
    <div className="eyebrow">MERCHANT SETUP</div>
    <h1>Connect Merchant</h1>
    <p>Save your business details and the UPI ID where customer payments should be sent.</p>
    <div className="provider-form-card">
      <div className="asset-heading"><strong><CreditCard size={17}/> Merchant details</strong><span>{upiConnected && businessName.trim().length >= 2 ? "Details ready" : "Complete required fields"}</span></div>
      <form className="profile-form" onSubmit={saveUpi}>
        <label className="field-label">Business / project name<input value={businessName} onChange={event => setBusinessName(event.target.value)} placeholder="Registered or public business name" minLength={2} maxLength={100} required /></label>
        <label className="field-label">Contact person name<input value={contactName} onChange={event => setContactName(event.target.value)} placeholder="Full name of the contact person" minLength={2} maxLength={120} required /></label>
        <label className="field-label">Contact email<input type="email" autoComplete="email" value={contactEmail} onChange={event => setContactEmail(event.target.value)} placeholder="you@example.com" maxLength={254} required /></label>
        <label className="field-label">Website (optional)<input type="url" value={website} onChange={event => setWebsite(event.target.value)} placeholder="https://example.com" /></label>
        <label className="field-label">UPI ID<input value={upiId} onChange={event => setUpiId(event.target.value)} placeholder="yourbusiness@okaxis" autoComplete="off" spellCheck={false} required /></label>
        <label className="field-label">Merchant display name<input value={merchantName} onChange={event => setMerchantName(event.target.value)} placeholder="Name customers see in checkout" minLength={2} maxLength={100} required /></label>
        <p className="tool-help">This UPI ID is used as the payment destination in generated UPI QR codes and app links. Keep it accurate and make sure it belongs to your merchant account.</p>
        <button className="submit-button" type="submit" disabled={busy || businessName.trim().length < 2 || contactName.trim().length < 2 || !contactEmailValid || !UPI_ID_PATTERN.test(upiId.trim()) || merchantName.trim().length < 2}>{busy ? "Saving…" : "Save UPI ID"}</button>
      </form>
      {upiConnected && <p className="tool-notice"><CheckCircle2 size={15}/> UPI destination configured: <strong>{upiId.trim()}</strong></p>}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong>Payment routing</strong><span>UPI intent / QR</span></div>
      <p className="tool-help">Each new payment link uses the saved UPI ID, amount and merchant name. The unique order reference is included in the UPI payment request as both the transaction reference (tr) and payment note (tn).</p>
      <p className="tool-help">Customers pay the UPI ID saved above using their UPI app. This is a direct UPI checkout handoff; it does not provide automatic bank confirmation. A bank/PSP integration is required before an order can be marked paid.</p>
    </div>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
  </section>;
}
