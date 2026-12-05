"use client";

import { FormEvent, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { getMerchantProfile, saveMerchantProfile, type MerchantProfile } from "@/lib/merchant";
import { Activity, ArrowUpRight, CheckCircle2, Code2, CreditCard, KeyRound, LayoutDashboard, Link2, LogOut, Menu, MousePointerClick, Palette, ShieldCheck, UserRound, X, ClipboardCheck } from "lucide-react";
import { auth, firebaseReady, loginWithEmail, registerWithEmail, signInWithGoogle, signOutUser } from "@/lib/firebase";
import MerchantTools from "@/components/merchant-tools";
import PaymentLinks from "@/components/payment-links";
import DashboardSnapshot from "@/components/dashboard-snapshot";
import PaymentButtonBuilder from "@/components/payment-button-builder";
import ConnectMerchant from "@/components/connect-merchant";
import PaymentVerification from "@/components/payment-verification";
import SubscriptionPlans from "@/components/subscription-plans";
import OrderReconciliation from "@/components/order-reconciliation";
import CheckoutDesignStudio from "@/components/checkout-design-studio";
import AdminDashboard from "@/components/admin-dashboard";

type AuthMode = "login" | "register";
type View = "overview" | "admin" | "profile" | "upi" | "tools" | "api-docs" | "payment-links" | "button-builder" | "connect-merchant" | "checkout-designs" | "payment-verification";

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

  function navigate(next: View) { setView(next); setMenuOpen(false); }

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
          {user.email?.trim().toLowerCase() === "chsandeep829@gmail.com" && <button type="button" onClick={() => navigate("admin")}><ShieldCheck size={17}/> Admin Dashboard</button>}
          <button type="button" onClick={() => navigate("payment-links")}><Link2 size={17}/> Create payment link</button>
          <button type="button" onClick={() => navigate("checkout-designs")}><Palette size={17}/> Checkout Designs</button>
          <button type="button" onClick={() => navigate("button-builder")}><MousePointerClick size={17}/> Payment button builder</button>
          <button type="button" onClick={() => navigate("tools")}><CreditCard size={17}/> Transactions & tools</button>
          <button type="button" onClick={() => navigate("api-docs")}><Code2 size={17}/> API & Docs</button>
          <button type="button" onClick={() => navigate("connect-merchant")}><CreditCard size={17}/> Connect Merchant</button>
          <button type="button" onClick={() => navigate("payment-verification")}><ClipboardCheck size={17}/> Payment Verification</button>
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
            <p>Manage your payment API, connect merchant providers and review transaction records.</p>
            <div className="feature-line"><Code2 size={18} /> Merchant API tools</div>
            <div className="feature-line"><CreditCard size={18} /> Merchant provider connections</div>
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
          {view === "admin" && user.email?.trim().toLowerCase() === "chsandeep829@gmail.com" && <AdminDashboard />}
          {view === "overview" && <>
            <div className="welcome-row home-welcome">
              <div><div className="eyebrow">PAYMENT OPERATIONS</div><h1>Good to see you, {user.displayName?.split(" ")[0] || "there"}.</h1><p>Here’s your UPI Gateway workspace at a glance.</p></div>
              <button className="signout" onClick={() => signOutUser()}><LogOut size={16} /> Sign out</button>
            </div>
            <div className="home-hero">
              <div className="home-hero-copy"><span className="home-kicker"><Activity size={14}/> WORKSPACE OVERVIEW</span><h2>Your payments,<br/><span>under control.</span></h2><p>Review payment activity, manage API access and connect supported merchant payment providers.</p><button className="hero-action" onClick={() => navigate("tools")}>Open transactions & tools <ArrowUpRight size={16}/></button></div>
              <div className="hero-visual"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-phone"><div className="phone-speaker"/><CreditCard size={30}/><strong>Merchant</strong><span>Provider connections</span><small>Secure workspace</small></div><div className="hero-float"><CheckCircle2 size={17}/><span>Activity monitor</span></div></div>
            </div>
            <DashboardSnapshot />
            <OrderReconciliation />
            <SubscriptionPlans />
            <div className="home-section-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>Quick access</h2></div><span>India · INR</span></div>
            <div className="home-shortcuts">
              <button className="home-shortcut" onClick={() => navigate("tools")}><span className="shortcut-icon"><CreditCard size={19}/></span><strong>Transactions</strong><small>Review recorded activity</small><ArrowUpRight size={16}/></button>
              <button className="home-shortcut" onClick={() => navigate("api-docs")}><span className="shortcut-icon"><KeyRound size={19}/></span><strong>API & Docs</strong><small>API keys and integration guide</small><ArrowUpRight size={16}/></button>
            </div>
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
          {view === "api-docs" && <><div className="welcome-row"><div><div className="eyebrow">DEVELOPER CENTRE</div><h1>API & Docs</h1><p>Manage API credentials and read the payment integration guide.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><MerchantTools section="api" activeTab="keys" onTabChange={() => {}} /></>}
          {view === "button-builder" && <><div className="welcome-row"><div><div className="eyebrow">WEBSITE WIDGET STUDIO</div><h1>Payment Button Builder</h1><p>Design a branded demo button and copy its safe preview snippet.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><PaymentButtonBuilder /></>}
          {view === "payment-links" && <><div className="welcome-row"><div><div className="eyebrow">SHAREABLE CHECKOUT</div><h1>Create payment link</h1><p>Generate and manage customer-specific payment instruction links.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><PaymentLinks /></>}
          {view === "connect-merchant" && <ConnectMerchant />}
          {view === "payment-verification" && <PaymentVerification />}
          {view === "checkout-designs" && <><div className="welcome-row"><div><div className="eyebrow">CHECKOUT DESIGN STUDIO</div><h1>Checkout Designs</h1><p>Explore and select from 10 premium customer checkout themes.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><CheckoutDesignStudio /></>}

        </section>
      )}
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
