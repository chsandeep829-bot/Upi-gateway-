"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { CheckCircle2, CreditCard, Landmark, RefreshCw, ShieldCheck } from "lucide-react";

type BankLookup = {
  valid: boolean;
  bankName?: string;
  branchName?: string;
  city?: string;
  state?: string;
  error?: string;
};

type SavedBankAccount = {
  accountNumberMasked: string;
  ifsc: string;
  bankName: string;
  branchName: string;
  city: string;
  state: string;
  accountHolderName: string;
  status: "verified";
  updatedAt: string;
};

async function request<T>(method: "GET" | "PUT", body?: unknown, query = ""): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch(`/api/merchant/bank-account${query}`, {
    method,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Bank account request failed.");
  return data as T;
}

export default function BankAccountTab() {
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [lookup, setLookup] = useState<BankLookup | null>(null);
  const [saved, setSaved] = useState<SavedBankAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    request<{ account: SavedBankAccount | null }>("GET")
      .then(result => {
        if (!active || !result.account) return;
        setSaved(result.account);
        setIfsc(result.account.ifsc);
        setAccountHolderName(result.account.accountHolderName);
        setNotice("Saved bank details loaded. Re-enter the account number to change it.");
      })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not load bank details."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const normalized = ifsc.trim().toUpperCase();
    setLookup(null);
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalized)) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const user = auth?.currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const response = await fetch(`/api/merchant/bank-account?ifsc=${encodeURIComponent(normalized)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "IFSC lookup failed.");
        setLookup(data as BankLookup);
      } catch (e) {
        if (!controller.signal.aborted) {
          setLookup({ valid: false, error: e instanceof Error ? e.message : "IFSC lookup failed." });
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [ifsc]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    const account = accountNumber.trim();
    const confirmation = confirmAccountNumber.trim();
    const normalizedIfsc = ifsc.trim().toUpperCase();
    const holder = accountHolderName.trim();

    if (!/^\d{9,18}$/.test(account)) {
      setError("Account number must contain 9–18 digits.");
      return;
    }
    if (account !== confirmation) {
      setError("Account numbers do not match.");
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizedIfsc)) {
      setError("Enter a valid 11-character IFSC code.");
      return;
    }
    if (!lookup?.valid) {
      setError("Wait for a successful IFSC lookup before saving.");
      return;
    }
    if (holder.length < 2 || holder.length > 120) {
      setError("Enter the account holder name (2–120 characters).");
      return;
    }

    setBusy(true);
    try {
      const result = await request<{ account: SavedBankAccount; message: string }>("PUT", {
        accountNumber: account,
        confirmAccountNumber: confirmation,
        ifsc: normalizedIfsc,
        accountHolderName: holder
      });
      setSaved(result.account);
      setAccountNumber("");
      setConfirmAccountNumber("");
      setNotice(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save bank details.");
    } finally {
      setBusy(false);
    }
  }

  const ifscValid = Boolean(lookup?.valid && lookup.bankName);

  return (
    <section className="bank-account-page">
      <div className="bank-account-heading">
        <div>
          <div className="eyebrow">SETTLEMENT DETAILS</div>
          <h1>Bank Account</h1>
          <p>Add the bank account details associated with your merchant workspace.</p>
        </div>
        <div className="bank-account-icon"><Landmark size={25}/></div>
      </div>

      {saved && (
        <div className="bank-saved-card">
          <div className="bank-saved-icon"><CheckCircle2 size={19}/></div>
          <div className="bank-saved-main">
            <strong>Bank details saved · Verified</strong>
            <span>{saved.bankName} · {saved.branchName}</span>
            <small>Account ending {saved.accountNumberMasked} · IFSC {saved.ifsc}</small>
          </div>
          <span className="bank-verified-pill">VERIFIED</span>
        </div>
      )}

      <div className="bank-form-card">
        <div className="bank-form-title">
          <div><CreditCard size={18}/><strong>Bank account information</strong></div>
          <span>India · INR</span>
        </div>
        {loading ? <p className="tool-help">Loading saved bank details…</p> : (
          <form className="profile-form" onSubmit={save}>
            <label className="field-label">Account number
              <input inputMode="numeric" autoComplete="off" value={accountNumber} onChange={e => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 18))} placeholder={saved ? "Enter new account number to update" : "Enter 9–18 digit account number"} required />
            </label>
            <label className="field-label">Confirm account number
              <input inputMode="numeric" autoComplete="off" value={confirmAccountNumber} onChange={e => setConfirmAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 18))} placeholder="Re-enter account number" required />
            </label>
            <label className="field-label">IFSC code
              <input autoComplete="off" spellCheck={false} value={ifsc} onChange={e => setIfsc(e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 11))} placeholder="e.g. SBIN0001234" maxLength={11} required />
            </label>

            {ifsc.length === 11 && (
              <div className={ifscValid ? "ifsc-lookup-result success" : "ifsc-lookup-result"}>
                {ifscValid ? <CheckCircle2 size={17}/> : <RefreshCw size={17}/>}
                <div>
                  <strong>{ifscValid ? lookup?.bankName : lookup?.error || "Checking IFSC…"}</strong>
                  {ifscValid && <span>{lookup?.branchName}{lookup?.city ? `, ${lookup.city}` : ""}{lookup?.state ? `, ${lookup.state}` : ""}</span>}
                </div>
              </div>
            )}

            <label className="field-label">Bank name
              <input value={lookup?.valid ? lookup.bankName || "" : saved && saved.ifsc === ifsc ? saved.bankName : ""} placeholder="Automatically filled after IFSC lookup" readOnly required />
            </label>
            <label className="field-label">Branch name
              <input value={lookup?.valid ? lookup.branchName || "" : saved && saved.ifsc === ifsc ? saved.branchName : ""} placeholder="Automatically filled after IFSC lookup" readOnly />
            </label>
            <label className="field-label">Account holder name
              <input value={accountHolderName} onChange={e => setAccountHolderName(e.target.value)} placeholder="Enter name as shown in bank records" minLength={2} maxLength={120} autoComplete="name" required />
            </label>

            <div className="bank-validation-note">
              <ShieldCheck size={17}/>
              <p>IFSC and account-number format are checked before saving. The Verified label means these onboarding checks passed; it does not confirm bank-account ownership or retrieve the bank's registered account-holder name.</p>
            </div>
            {error && <p className="tool-error" role="alert">{error}</p>}
            {notice && <p className="tool-notice" role="status">{notice}</p>}
            <button className="submit-button" type="submit" disabled={busy || !ifscValid || accountNumber.length < 9 || accountNumber !== confirmAccountNumber || accountHolderName.trim().length < 2}>
              {busy ? "Saving bank details…" : saved ? "Update bank account" : "Save bank account"}
            </button>
          </form>
        )}
      </div>
      <p className="bank-account-footnote">Your full account number is encrypted before storage. The dashboard only displays its last four digits. No UPI ID or penny-drop payment is required for this onboarding form.</p>
    </section>
  );
}
