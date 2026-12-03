"use client";

import { FormEvent, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { getMerchantProfile, saveMerchantProfile, type MerchantProfile } from "@/lib/merchant";
import { Activity, ArrowUpRight, BellRing, CheckCircle2, Code2, CreditCard, Download, KeyRound, LayoutDashboard, Link2, LogOut, Menu, MousePointerClick, ShieldCheck, Smartphone, UserRound, Webhook, X } from "lucide-react";
import { auth, firebaseReady, loginWithEmail, registerWithEmail, signInWithGoogle, signOutUser } from "@/lib/firebase";
import MerchantTools from "@/components/merchant-tools";
import PaymentLinks from "@/components/payment-links";
import DashboardSnapshot from "@/components/dashboard-snapshot";
import PaymentButtonBuilder from "@/components/payment-button-builder";

type AuthMode = "login" | "register";
type View = "overview" | "profile" | "upi" | "tools" | "api-docs" | "payment-links" | "button-builder" | "connect-app";

function friendlyAuthError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  const messages: Record<string, string> = {
    "auth/email-already-in-use": "An account with this email already exists. Please sign in.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Choose a password with at least 6 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/popup-closed-by-user": "The Google sign-in window was closed before completing.",
    "auth/popup-blocked": "Your browser blocked the Google sign-in window. Allow popups and try again.",
    "auth/unauthorized-domain": "This domain is not authorized in Firebase Authentication.",
    "auth/operation-not-allowed": "This sign-in method is not enabled in Firebase Authentication.",
    "auth/network-request-failed": "Network error. Check your connection and try again."
  };
  return messages[code] || (error instanceof Error ? error.message : "Authentication failed. Please try again.");
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [website, setWebsite] = useState("");
  const [upiId, setUpiId] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [paymentMerchantName, setPaymentMerchantName] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<View>("overview");
  const [pairingCode, setPairingCode] = useState("");
  const [pairingBusy, setPairingBusy] = useState(false);
  const [pairingMessage, setPairingMessage] = useState("");
  const [pairedDeviceCount, setPairedDeviceCount] = useState(0);
  const [deviceStatusMessage, setDeviceStatusMessage] = useState("");
  const [macroConnected, setMacroConnected] = useState(false);
  const [macroLastSeen, setMacroLastSeen] = useState<string | null>(null);
  const [macroToken, setMacroToken] = useState("");
  const [macroMessage, setMacroMessage] = useState("");
  const [macroBusy, setMacroBusy] = useState(false);

  useEffect(() => {
    if (!auth) { setLoading(false); return; }
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser) {
        getMerchantProfile(currentUser.uid).then((profile) => {
          if (profile) { setBusinessName(profile.businessName); setWebsite(profile.website); setUpiId(profile.upiId || ""); setMerchantId(profile.merchantId || ""); setPaymentMerchantName(profile.paymentMerchantName || ""); }
        }).catch((err) => setProfileMessage("Could not load saved business details: " + (err instanceof Error ? err.message : "Unknown server error.")));
      } else { setBusinessName(""); setWebsite(""); setUpiId(""); setMerchantId(""); setPaymentMerchantName(""); setView("overview"); }
    });
  }, []);

  function changeMode(next: AuthMode) { setMode(next); setError(""); }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      if (mode === "register") await registerWithEmail(name, email, password);
      else await loginWithEmail(email, password);
    } catch (err) { setError(friendlyAuthError(err)); }
    finally { setBusy(false); }
  }

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user) return;
    setProfileBusy(true); setProfileMessage("");
    try {
      const profile: MerchantProfile = { uid: user.uid, businessName: businessName.trim(), contactName: user.displayName || "", contactEmail: user.email || "", website: website.trim(), upiId, merchantId, paymentMerchantName, country: "IN", currency: "INR", onboardingStatus: businessName.trim().length >= 2 ? "profile_complete" : "profile_incomplete" };
      await saveMerchantProfile(profile); setProfileMessage("Business details saved.");
    } catch (err) { setProfileMessage(err instanceof Error ? err.message : "Could not save business details. Check Turso and server environment settings."); }
    finally { setProfileBusy(false); }
  }

  async function handleGoogleSignIn() {
    setError(""); setBusy(true);
    try { await signInWithGoogle(); }
    catch (err) { setError(friendlyAuthError(err)); setBusy(false); }
  }

  async function claimPairingCode() {
    if (!user) return;
    const code = pairingCode.trim();
    if (!/^\d{8}$/.test(code)) { setPairingMessage("Enter the 8-digit code shown in the Android app."); return; }
    setPairingBusy(true);
    setPairingMessage("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/notification/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "claim", code })
      });
      const data = await response.json() as { claimed?: boolean; error?: string };
      if (!response.ok || !data.claimed) throw new Error(data.error || "Could not connect this device.");
      setPairingCode("");
      setPairingMessage("Device paired successfully. Return to the Android app and tap Check connection.");
      await refreshPairingStatus();
    } catch (err) {
      setPairingMessage(err instanceof Error ? err.message : "Could not connect this device.");
    } finally { setPairingBusy(false); }
  }

  async function refreshPairingStatus() {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/notification/pair", { headers: { Authorization: "Bearer " + token } });
      const data = await response.json() as { devices?: { deviceId: string; lastSeenAt: string }[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not check device status.");
      setPairedDeviceCount(data.devices?.length || 0);
      setDeviceStatusMessage(data.devices?.length ? "Connected device found. Last activity: " + new Date(data.devices[0].lastSeenAt).toLocaleString() : "No notification listener device is paired yet.");
    } catch (err) {
      setDeviceStatusMessage(err instanceof Error ? err.message : "Could not check device status.");
    }
  }


  async function refreshMacroStatus() {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/macrodroid/connection", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      const data = await response.json() as { connected?: boolean; lastSeenAt?: string | null; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not check MacroDroid status.");
      setMacroConnected(Boolean(data.connected));
      setMacroLastSeen(data.lastSeenAt || null);
      setMacroMessage(data.connected ? "MacroDroid connection is active." : "No MacroDroid connection is active.");
    } catch (err) { setMacroMessage(err instanceof Error ? err.message : "Could not check MacroDroid status."); }
  }

  async function createMacroConnection() {
    if (!user) return;
    setMacroBusy(true); setMacroMessage(""); setMacroToken("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/macrodroid/connection", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "connect" })
      });
      const data = await response.json() as { connected?: boolean; token?: string; error?: string };
      if (!response.ok || !data.token) throw new Error(data.error || "Could not create MacroDroid connection.");
      setMacroConnected(true); setMacroToken(data.token);
      setMacroMessage("Connection created. Copy the token into MacroDroid now; it will not be shown again.");
    } catch (err) { setMacroMessage(err instanceof Error ? err.message : "Could not create MacroDroid connection."); }
    finally { setMacroBusy(false); }
  }

  async function revokeMacroConnection() {
    if (!user || !window.confirm("Disconnect MacroDroid? Existing macros will stop uploading events.")) return;
    setMacroBusy(true); setMacroMessage("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/macrodroid/connection", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "revoke" })
      });
      const data = await response.json() as { revoked?: boolean; error?: string };
      if (!response.ok || !data.revoked) throw new Error(data.error || "Could not disconnect MacroDroid.");
      setMacroConnected(false); setMacroLastSeen(null); setMacroToken("");
      setMacroMessage("MacroDroid has been disconnected. Remove the old token from your macro.");
    } catch (err) { setMacroMessage(err instanceof Error ? err.message : "Could not disconnect MacroDroid."); }
    finally { setMacroBusy(false); }
  }

  function navigate(next: View) { setView(next); setMenuOpen(false); if (next === "connect-app") void refreshMacroStatus(); }

  if (loading) return <main className="shell"><div className="loading-screen">Loading your secure workspace…</div></main>;

  return (
    <main className="shell">
      <header className="topbar">
        {user && <button className="menu-trigger" type="button" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={19} /></button>}
        <a className="brand" href="#"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></a>
        <span className="status"><i /> {user ? "Merchant workspace" : "Developer preview"}</span>
      </header>
      {user && <>
        {menuOpen && <button className="drawer-backdrop" aria-label="Close navigation menu" onClick={() => setMenuOpen(false)} />}
        <nav className={`app-drawer ${menuOpen ? "open" : ""}`} aria-label="Main navigation">
          <div className="drawer-title">UPI Gateway<span>PAYMENT OPERATIONS</span></div>
          <button type="button" onClick={() => navigate("overview")}><LayoutDashboard size={17}/> Overview</button>
          <button type="button" onClick={() => navigate("payment-links")}><Link2 size={17}/> Create payment link</button>
          <button type="button" onClick={() => navigate("button-builder")}><MousePointerClick size={17}/> Payment button builder</button>
          <button type="button" onClick={() => navigate("tools")}><CreditCard size={17}/> Transactions & tools</button>
          <button type="button" onClick={() => navigate("api-docs")}><Code2 size={17}/> API & Docs</button>
          <button type="button" onClick={() => navigate("connect-app")}><Smartphone size={17}/> Connect App</button>
          <button type="button" onClick={() => navigate("profile")}><UserRound size={17}/> Business profile</button>
          <button type="button" onClick={() => navigate("upi")}><CreditCard size={17}/> UPI details</button>
          <div className="drawer-footer"><ShieldCheck size={15}/> Secure merchant workspace</div>
          <button type="button" onClick={() => setMenuOpen(false)}><X size={17}/> Close menu</button>
        </nav>
      </>}
      {!user ? (
        <section className="auth-layout">
          <div className="intro">
            <div className="eyebrow"><ShieldCheck size={15} /> MERCHANT PAYMENT OPERATIONS</div>
            <h1>UPI activity,<br /><span>all in one place.</span></h1>
            <p>Manage your payment API, review transaction activity and work alongside your Android notification-listener app.</p>
            <div className="feature-line"><Code2 size={18} /> Merchant API tools</div>
            <div className="feature-line"><BellRing size={18} /> Notification-led activity review</div>
          </div>
          <div className="login-card">
            <div className="login-icon"><KeyRound size={23} /></div>
            <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
            <p>{mode === "login" ? "Sign in to open your payment operations dashboard." : "Register to create your workspace."}</p>
            <div className="auth-tabs">
              <button type="button" className={mode === "login" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("login")}>Login</button>
              <button type="button" className={mode === "register" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("register")}>Create account</button>
            </div>
            <form className="auth-form" onSubmit={handleEmailSubmit}>
              {mode === "register" && <label className="field-label">Full name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" required /></label>}
              <label className="field-label">Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required /></label>
              <label className="field-label">Password<span className="password-wrap"><input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" required /><button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></span></label>
              <button className="submit-button" type="submit" disabled={!firebaseReady || busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in with email" : "Create account"} <ArrowUpRight size={16} /></button>
            </form>
            <div className="separator"><span>OR</span></div>
            <button className="google-button" onClick={handleGoogleSignIn} disabled={!firebaseReady || busy}><span className="google-g">G</span> Continue with Google <ArrowUpRight size={16} /></button>
            {!firebaseReady && <p className="hint">Firebase configuration is missing. Add the NEXT_PUBLIC_FIREBASE values to your deployment environment.</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="secure-note"><ShieldCheck size={14} /> Authentication powered by Firebase</div>
          </div>
        </section>
      ) : (
        <section className="dashboard">
          {view === "overview" && <>
            <div className="welcome-row home-welcome">
              <div><div className="eyebrow">PAYMENT OPERATIONS</div><h1>Good to see you, {user.displayName?.split(" ")[0] || "there"}.</h1><p>Here’s your UPI Gateway workspace at a glance.</p></div>
              <button className="signout" onClick={() => signOutUser()}><LogOut size={16} /> Sign out</button>
            </div>
            <div className="home-hero">
              <div className="home-hero-copy"><span className="home-kicker"><Activity size={14}/> WORKSPACE OVERVIEW</span><h2>Your payments,<br/><span>under control.</span></h2><p>Review payment activity, manage API access and use your Android listener to bring selected app notifications into your workflow.</p><button className="hero-action" onClick={() => navigate("tools")}>Open transactions & tools <ArrowUpRight size={16}/></button></div>
              <div className="hero-visual"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-phone"><div className="phone-speaker"/><BellRing size={30}/><strong>UPI alert</strong><span>Notification listener</span><small>Local preview</small></div><div className="hero-float"><CheckCircle2 size={17}/><span>Activity monitor</span></div></div>
            </div>
            <DashboardSnapshot />
            <section className="free-plan-overview">
              <div><div className="eyebrow">CURRENT SUBSCRIPTION</div><h2>Free plan · ₹0/month</h2><p>0% platform transaction commission · 5 generated payment links per calendar month · unlimited webhook endpoints.</p></div>
              <div className="free-plan-feature-list"><span><CheckCircle2 size={15}/> Payment links</span><span><CheckCircle2 size={15}/> Hosted checkout buttons</span><span><CheckCircle2 size={15}/> Android notification companion</span><span><CheckCircle2 size={15}/> Webhook endpoints</span></div>
              <small>Monthly allowance counts generated payment requests, not confirmed or settled transactions. SMS/notification signals are provisional and are not bank-API verification.</small>
            </section>
            <div className="home-section-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>Quick access</h2></div><span>India · INR</span></div>
            <div className="home-shortcuts">
              <button className="home-shortcut" onClick={() => navigate("tools")}><span className="shortcut-icon"><CreditCard size={19}/></span><strong>Transactions</strong><small>Review recorded activity</small><ArrowUpRight size={16}/></button>
              <button className="home-shortcut" onClick={() => navigate("api-docs")}><span className="shortcut-icon"><KeyRound size={19}/></span><strong>API & Docs</strong><small>API keys, webhooks and integration guide</small><ArrowUpRight size={16}/></button>
              <button className="home-shortcut" onClick={() => navigate("api-docs")}><span className="shortcut-icon"><Webhook size={19}/></span><strong>Webhook settings</strong><small>Configure endpoint and signing secret</small><ArrowUpRight size={16}/></button>
            </div>
            <section className="listener-home-card">
              <div className="listener-icon"><Smartphone size={23}/></div>
              <div className="listener-copy"><div className="eyebrow">ANDROID COMPANION APP</div><h2>Notification Forwarder</h2><p>Use the separate UPI Gateway Notification Forwarder app to select which installed apps may share event metadata. Notification titles and message previews remain encrypted on the phone and are not uploaded.</p><div className="listener-status"><span className="status-dot"/>Separate Android app · one-time pairing available</div></div>
              <button className="listener-open" onClick={() => navigate("connect-app")}>Connect app <ArrowUpRight size={15}/></button>
            </section>
            <div className="notice listener-safety"><ShieldCheck size={18}/><div><strong>Payment status safety</strong><p>Notification previews are informational only. They can be delayed, incomplete or spoofed, so this dashboard will not treat a notification by itself as verified payment or mark an order paid from it.</p></div></div>
          </>}
          {view === "profile" && <section className="profile-page">
            <div className="eyebrow">WORKSPACE SETTINGS</div><h1>Business profile</h1><p>These details personalise your workspace. They do not connect a payment provider or activate payment processing.</p>
            <form onSubmit={handleProfileSave} className="profile-form profile-form-page">
              <label className="field-label">Business / project name<input value={businessName} onChange={(event) => setBusinessName(event.target.value)} minLength={2} maxLength={100} required placeholder="Your business name" /></label>
              <label className="field-label">Website (optional)<input type="url" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://example.com" /></label>
              <div className="profile-meta"><span>Country: India</span><span>Currency: INR</span><span>Account: {user.email}</span></div>
              <button className="submit-button" type="submit" disabled={profileBusy}>{profileBusy ? "Saving…" : "Save business details"}</button>
              {profileMessage && <p className="profile-message" role="status">{profileMessage}</p>}
            </form>
          </section>}
          {view === "upi" && <section className="profile-page upi-settings-page">
            <div className="eyebrow">PAYMENT PAGE SETTINGS</div><h1>UPI details</h1>
            <p>Enter the details customers should see on your public payment-details page. This page displays information only; it does not initiate or verify a payment.</p>
            <form onSubmit={async (event) => {
              event.preventDefault(); if (!user) return;
              setProfileBusy(true); setProfileMessage("");
              try {
                const profile: MerchantProfile = { uid: user.uid, businessName: businessName.trim() || paymentMerchantName.trim(), contactName: user.displayName || "", contactEmail: user.email || "", website: website.trim(), upiId: upiId.trim(), merchantId: merchantId.trim(), paymentMerchantName: paymentMerchantName.trim(), country: "IN", currency: "INR", onboardingStatus: "profile_complete" };
                await saveMerchantProfile(profile); setProfileMessage("UPI details saved.");
              } catch (err) { setProfileMessage(err instanceof Error ? err.message : "Could not save UPI details."); }
              finally { setProfileBusy(false); }
            }} className="profile-form profile-form-page">
              <label className="field-label">UPI ID<input value={upiId} onChange={(event) => setUpiId(event.target.value)} placeholder="yourname@bank" autoComplete="off" required /></label>
              <label className="field-label">Merchant ID<input value={merchantId} onChange={(event) => setMerchantId(event.target.value)} placeholder="e.g. STORE_001" minLength={3} maxLength={40} autoComplete="off" required /></label>
              <label className="field-label">Merchant name<input value={paymentMerchantName} onChange={(event) => setPaymentMerchantName(event.target.value)} placeholder="Name customers should see" minLength={2} maxLength={100} required /></label>
              <div className="upi-public-preview"><strong>Public payment-details URL</strong><code>{typeof window !== "undefined" ? window.location.origin : ""}/pay/{merchantId || "YOUR_MERCHANT_ID"}</code><span>Anyone with this URL can view the details you save.</span>{merchantId.trim() && <a className="upi-public-link" href={`/pay/${encodeURIComponent(merchantId.trim())}`} target="_blank" rel="noreferrer">Open public payment page ↗</a>}</div>
              <button className="submit-button" type="submit" disabled={profileBusy}>{profileBusy ? "Saving…" : "Save UPI details"}</button>
              {profileMessage && <p className="profile-message" role="status">{profileMessage}</p>}
            </form>
          </section>}
          {view === "tools" && <><div className="welcome-row"><div><div className="eyebrow">PAYMENT OPERATIONS</div><h1>Transactions & tools</h1><p>Review payment links, transactions, private files and security activity.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><MerchantTools section="operations" activeTab="links" onTabChange={() => {}} /></>}
          {view === "api-docs" && <><div className="welcome-row"><div><div className="eyebrow">DEVELOPER CENTRE</div><h1>API & Docs</h1><p>Manage API credentials and webhook settings, and read the payment integration guide.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><MerchantTools section="api" activeTab="keys" onTabChange={() => {}} /></>}
          {view === "button-builder" && <><div className="welcome-row"><div><div className="eyebrow">WEBSITE WIDGET STUDIO</div><h1>Payment Button Builder</h1><p>Design a branded demo button and copy its safe preview snippet.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><PaymentButtonBuilder /></>}
          {view === "payment-links" && <><div className="welcome-row"><div><div className="eyebrow">SHAREABLE CHECKOUT</div><h1>Create payment link</h1><p>Generate and manage customer-specific payment instruction links.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><PaymentLinks /></>}
          {view === "connect-app" && <section className="profile-page connect-app-page">
            <div className="eyebrow">MACRODROID AUTOMATION</div>
            <h1>Connect MacroDroid</h1>
            <p>Use MacroDroid on your Android phone to forward bank-credit SMS or selected UPI-app notifications to this merchant workspace. Only send transaction fields needed for matching; do not forward OTPs, PINs, passwords or unrelated messages.</p>
            <div className="listener-home-card pairing-card">
              <div className="listener-icon"><Smartphone size={23}/></div>
              <div className="listener-copy">
                <div className="eyebrow">SECURE WEBHOOK CONNECTION</div>
                <h2>{macroConnected ? "MacroDroid is connected" : "Create a MacroDroid connection"}</h2>
                <p>{macroConnected ? "Your webhook credential is active. You can rotate it at any time." : "Generate a private bearer token for your MacroDroid HTTP Request action. The token is shown only once."}</p>
                {macroToken && <label className="field-label">New webhook token — copy it now<input readOnly value={macroToken} onFocus={(event) => event.currentTarget.select()} /></label>}
                {macroMessage && <p className="profile-message" role="status">{macroMessage}</p>}
              </div>
              <div className="macro-actions">
                <button className="listener-open" type="button" onClick={createMacroConnection} disabled={macroBusy}>{macroBusy ? "Please wait…" : macroConnected ? "Rotate token" : "Connect MacroDroid"}</button>
                {macroConnected && <button className="signout" type="button" onClick={revokeMacroConnection} disabled={macroBusy}>Disconnect</button>}
              </div>
            </div>
            <div className="tool-row">
              <div><strong>Connection status</strong><p>{macroConnected ? "Connected" : "Not connected"}{macroLastSeen ? " · Last event: " + new Date(macroLastSeen).toLocaleString() : ""}</p></div>
              <button type="button" className="signout" onClick={refreshMacroStatus}>Refresh status</button>
            </div>
            <div className="home-section-heading"><div><div className="eyebrow">MACRODROID SETUP</div><h2>Configure your macro</h2></div></div>
            <div className="tool-content">
              <div className="tool-row"><div><strong>1. Install MacroDroid</strong><p>Install MacroDroid from its official Google Play listing and create a dedicated macro for bank-credit messages.</p><a href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noreferrer">Open MacroDroid on Google Play ↗</a></div></div>
              <div className="tool-row"><div><strong>2. Choose a trigger</strong><p>Select SMS Received for your bank's credit alerts, or Notification Received for a chosen UPI app. Limit the trigger to trusted bank senders or the exact app. Grant only the Android permissions required for that trigger.</p></div></div>
              <div className="tool-row"><div><strong>3. Extract transaction fields</strong><p>Use MacroDroid text-processing actions to populate variables: transactionRef (UTR/reference), amount (rupees), occurredAt (ISO-8601 timestamp), eventId (unique ID), and optional payerName, bankName, accountLast4 and source. Do not forward the entire SMS body.</p></div></div>
              <div className="tool-row"><div><strong>4. Add HTTP Request action</strong><p>Method: POST. URL: <code>{typeof window !== "undefined" ? window.location.origin : "https://YOUR-DOMAIN"}/api/macrodroid/events</code>. Content-Type: application/json. Authorization header: <code>Bearer YOUR_WEBHOOK_TOKEN</code> (use the token generated above).</p></div></div>
              <div className="tool-row"><div><strong>5. Send this JSON body</strong><pre className="macro-json">{'{"eventId":"unique-event-id","transactionRef":"BANK-UTR","amount":"1.00","occurredAt":"2026-12-03T06:36:00+05:30","source":"Airtel Payments Bank SMS","payerName":"Payer name","bankName":"Airtel Payments Bank","accountLast4":"5139"}'}</pre><p>Replace example values with MacroDroid variables. The amount must be in rupees, not paise. The transaction reference is required.</p></div></div>
              <div className="tool-row"><div><strong>6. Test the connection</strong><p>Send one genuine low-value test credit notification, then check the MacroDroid HTTP response and your Transactions & tools page. Do not use a fabricated transaction as proof of payment.</p></div></div>
            </div>
            <div className="notice listener-safety"><ShieldCheck size={18}/><div><strong>Privacy and payment verification</strong><p>This endpoint stores only structured transaction fields, not the full SMS text. MacroDroid observations and UTR matches are provisional: SMS can be spoofed or delayed. Do not automatically mark an order paid from a forwarded message alone; use bank/provider confirmation or manual admin review.</p></div></div>
          </section>}
        </section>
      )}
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
