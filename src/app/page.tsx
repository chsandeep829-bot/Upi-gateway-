"use client";

import { FormEvent, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { Activity, ArrowUpRight, CheckCircle2, Code2, CreditCard, KeyRound, LayoutDashboard, Link2, LogOut, Menu, Palette, ShieldCheck, X, ClipboardCheck, Landmark, Sparkles } from "lucide-react";
import { auth, firebaseReady, loginWithEmail, registerWithEmail, sendPasswordReset, signInWithGoogle, signInWithNativeGoogleIdToken, signOutUser } from "@/lib/firebase";
import MerchantTools from "@/components/merchant-tools";
import PaymentLinks from "@/components/payment-links";
import DashboardSnapshot from "@/components/dashboard-snapshot";
import ConnectMerchant from "@/components/connect-merchant";
import PaymentVerification from "@/components/payment-verification";
import SubscriptionPlans from "@/components/subscription-plans";
import OrderReconciliation from "@/components/order-reconciliation";
import CheckoutDesignStudio from "@/components/checkout-design-studio";
import AdminDashboard from "@/components/admin-dashboard";
import WebhookSettings from "@/components/webhook-settings";
import BankAccountTab from "@/components/bank-account-tab";
import WorkspaceUpgrades from "@/components/workspace-upgrades";

type AuthMode = "login" | "register";
declare global { interface Window { AndroidAuthBridge?: { launchGoogleSignIn: () => void } } }
type View = "overview" | "admin" | "premium" | "api-docs" | "payment-links" | "connect-merchant" | "checkout-designs" | "payment-verification" | "webhooks" | "bank-account" | "workspace-tools";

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
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<View>("overview");

  useEffect(() => {
    if (!auth) { setLoading(false); return; }
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (!currentUser) setView("overview");
    });
  }, []);

  function changeMode(next: AuthMode) { setMode(next); setError(""); setNotice(""); }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      if (mode === "register") await registerWithEmail(name, email, password);
      else await loginWithEmail(email, password);
    } catch (err) { setError(friendlyAuthError(err)); }
    finally { setBusy(false); }
  }

  async function handleForgotPassword() {
    setError(""); setNotice("");
    if (!email.trim()) { setError("Enter your email address first, then choose Forgot password."); return; }
    setBusy(true);
    try { await sendPasswordReset(email); setNotice("If an account exists for this email, Firebase will send a password-reset link. Check Inbox, Spam and Promotions. If nothing arrives, verify the email address and Firebase Authentication email settings."); }
    catch (err) { setError(friendlyAuthError(err)); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const handleNativeGoogleToken = async (event: Event) => {
      const idToken = (event as CustomEvent<string>).detail;
      if (!idToken) return;
      setError(""); setBusy(true);
      try { await signInWithNativeGoogleIdToken(idToken); }
      catch (err) { setError(friendlyAuthError(err)); }
      finally { setBusy(false); }
    };
    const handleNativeGoogleCancelled = () => setBusy(false);
    const handleNativeGoogleError = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setError(detail || "Google sign-in could not start. Check the Android OAuth configuration.");
      setBusy(false);
    };
    window.addEventListener("native-google-id-token", handleNativeGoogleToken);
    window.addEventListener("native-google-sign-in-cancelled", handleNativeGoogleCancelled);
    window.addEventListener("native-google-sign-in-error", handleNativeGoogleError);
    return () => {
      window.removeEventListener("native-google-id-token", handleNativeGoogleToken);
      window.removeEventListener("native-google-sign-in-cancelled", handleNativeGoogleCancelled);
      window.removeEventListener("native-google-sign-in-error", handleNativeGoogleError);
    };
  }, []);

  async function handleGoogleSignIn() {
    setError("");
    if (window.AndroidAuthBridge?.launchGoogleSignIn) {
      setBusy(true);
      try { window.AndroidAuthBridge.launchGoogleSignIn(); }
      catch (err) { setError(friendlyAuthError(err)); setBusy(false); }
      return;
    }
    setBusy(true);
    try { await signInWithGoogle(); }
    catch (err) { setError(friendlyAuthError(err)); setBusy(false); }
  }

  function navigate(next: View) { setView(next); setMenuOpen(false); }

  if (loading) return <main className="shell"><div className="loading-screen">Loading your secure workspace…</div></main>;

  return (
    <main className="shell">
      <header className="topbar">
        {user && <button className="menu-trigger" type="button" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={19} /></button>}
        <a className="brand" href="#"><img className="brand-mark-image" src="/brand/sandeep-upi-logo.svg" alt="" /><span>UPI<span className="muted"> Gateway</span></span></a>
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
          <button type="button" onClick={() => navigate("api-docs")}><Code2 size={17}/> API & Docs</button>
          <button type="button" onClick={() => navigate("webhooks")}><Link2 size={17}/> Webhooks</button>
          <button type="button" onClick={() => navigate("connect-merchant")}><CreditCard size={17}/> Connect Merchant</button>
          <button type="button" onClick={() => navigate("bank-account")}><Landmark size={17}/> Bank Account</button>
          <button type="button" onClick={() => navigate("workspace-tools")}><Sparkles size={17}/> Workspace Tools</button>
          <button type="button" onClick={() => navigate("payment-verification")}><ClipboardCheck size={17}/> Payment Verification</button>
          <button type="button" onClick={() => navigate("premium")}><ShieldCheck size={17}/> Premium</button>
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
            <img className="auth-brand-art" src="/brand/sandeep-upi-logo.svg" alt="Sandeep UPI Gateway logo" />
          </div>
          <div className="login-card">
            <img className="login-brand-logo" src="/brand/sandeep-upi-logo.svg" alt="Sandeep UPI Gateway" />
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
              {mode === "login" && <button type="button" className="forgot-password" onClick={handleForgotPassword} disabled={!firebaseReady || busy}>Forgot password?</button>}
              <button className="submit-button" type="submit" disabled={!firebaseReady || busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in with email" : "Create account"} <ArrowUpRight size={16} /></button>
            </form>
            <div className="separator"><span>OR</span></div>
            <button className="google-button" onClick={handleGoogleSignIn} disabled={!firebaseReady || busy}><span className="google-g">G</span> Continue with Google <ArrowUpRight size={16} /></button>
            {!firebaseReady && <p className="hint">Firebase configuration is missing. Add the NEXT_PUBLIC_FIREBASE values to your deployment environment.</p>}
            {notice && <p className="auth-success" role="status">{notice}</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="secure-note"><ShieldCheck size={14} /> Authentication powered by Firebase</div>
          </div>
        </section>
      ) : (
        <section className="dashboard app-dashboard">
          <aside className="app-primary-nav" aria-label="Workspace navigation">
            <div className="app-nav-brand"><img className="app-nav-logo-image" src="/brand/sandeep-upi-logo.svg" alt="" /><span>UPI Gateway<small>MERCHANT CONSOLE</small></span></div>
            <div className="app-nav-label">WORKSPACE</div>
            <button type="button" className={view === "overview" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("overview")}><LayoutDashboard size={18}/> <span>Home</span></button>
            <button type="button" className={view === "payment-links" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("payment-links")}><Link2 size={18}/> <span>Payment links</span></button>
            <button type="button" className={view === "payment-verification" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("payment-verification")}><ClipboardCheck size={18}/> <span>Verification</span></button>
            <button type="button" className={view === "api-docs" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("api-docs")}><Code2 size={18}/> <span>API & Docs</span></button>
            <button type="button" className={view === "webhooks" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("webhooks")}><Activity size={18}/> <span>Webhooks</span></button>
            <div className="app-nav-label app-nav-label-spaced">ACCOUNT</div>
            <button type="button" className={view === "bank-account" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("bank-account")}><Landmark size={18}/> <span>Business profile</span></button>
            <button type="button" className={view === "workspace-tools" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("workspace-tools")}><Sparkles size={18}/> <span>Workspace tools</span></button>
            <button type="button" className={view === "premium" ? "app-nav-item active" : "app-nav-item"} onClick={() => navigate("premium")}><ShieldCheck size={18}/> <span>Plans</span></button>
            <div className="app-nav-bottom"><span className="app-nav-secure"><ShieldCheck size={15}/> Secure workspace</span><button type="button" onClick={() => signOutUser()}><LogOut size={16}/> Sign out</button></div>
          </aside>
          <div className="app-main-column">
            <div className="app-mobile-heading"><div><span className="eyebrow">UPI GATEWAY</span><strong>{view === "overview" ? "Home" : view === "payment-links" ? "Payment links" : view === "payment-verification" ? "Verification" : view === "api-docs" ? "API & Docs" : view === "webhooks" ? "Webhooks" : view === "bank-account" ? "Business profile" : view === "premium" ? "Plans" : view === "workspace-tools" ? "Workspace tools" : "Workspace"}</strong></div><span className="app-avatar">{(user.displayName || user.email || "M").slice(0,1).toUpperCase()}</span></div>
            <div className="app-main-content">
          {view === "admin" && user.email?.trim().toLowerCase() === "chsandeep829@gmail.com" && <AdminDashboard />}
          {view === "overview" && <>
            <div className="overview-header">
              <div><div className="eyebrow">MERCHANT WORKSPACE</div><h1>Welcome back, {user.displayName?.split(" ")[0] || "there"}</h1><p>Your payment operations, plan and recent activity in one place.</p></div>
              <button className="signout" onClick={() => signOutUser()}><LogOut size={16}/> Sign out</button>
            </div>
            <div className="overview-hero">
              <div className="overview-hero-copy"><span className="overview-chip"><Activity size={14}/> LIVE WORKSPACE</span><h2>Payments made<br/><span>easier to manage.</span></h2><p>Create payment links, review activity and manage your integrations from one secure workspace.</p><div className="overview-actions"><button className="hero-action" onClick={() => navigate("payment-links")}>Create payment link <ArrowUpRight size={16}/></button><button className="overview-secondary" onClick={() => navigate("premium")}>Explore Premium <ShieldCheck size={16}/></button></div></div>
              <div className="overview-hero-art"><div className="overview-glow"/><div className="overview-art-card"><div className="overview-art-top"><span>UPI GATEWAY</span><span><i/> ACTIVE</span></div><div className="overview-art-icon"><CreditCard size={30}/></div><strong>Merchant console</strong><small>One workspace. Clear visibility.</small><div className="overview-art-bars"><i/><i/><i/></div></div><div className="overview-art-float"><CheckCircle2 size={16}/> Workspace ready</div></div>
            </div>
            <div className="overview-section-title"><div><div className="eyebrow">AT A GLANCE</div><h2>Workspace activity</h2></div></div>
            <DashboardSnapshot />
            <OrderReconciliation />
            <div className="overview-section-title"><div><div className="eyebrow">GET MORE CAPACITY</div><h2>Upgrade your plan</h2><p>View available tiers, prices and monthly allowances.</p></div><button className="overview-text-button" onClick={() => navigate("premium")}>View all plans <ArrowUpRight size={15}/></button></div>
            <div className="overview-plan-teaser"><div><span className="overview-chip"><ShieldCheck size={13}/> PREMIUM PLANS</span><strong>More links. More room to grow.</strong><p>Choose Starter, Growth or Business based on your monthly needs.</p></div><button className="hero-action" onClick={() => navigate("premium")}>Compare plans <ArrowUpRight size={16}/></button></div>
            <div className="overview-section-title"><div><div className="eyebrow">SHORTCUTS</div><h2>Quick access</h2></div></div>
            <div className="home-shortcuts">
              <button className="home-shortcut" onClick={() => navigate("payment-links")}><span className="shortcut-icon"><Link2 size={19}/></span><strong>Payment links</strong><small>Create and manage links</small><ArrowUpRight size={16}/></button>
              <button className="home-shortcut" onClick={() => navigate("api-docs")}><span className="shortcut-icon"><KeyRound size={19}/></span><strong>API & Docs</strong><small>API keys and integration guide</small><ArrowUpRight size={16}/></button>
              <button className="home-shortcut" onClick={() => navigate("connect-merchant")}><span className="shortcut-icon"><CreditCard size={19}/></span><strong>Connect merchant</strong><small>Configure notification forwarding</small><ArrowUpRight size={16}/></button>
            </div>
          </>}
          {view === "premium" && <><div className="welcome-row"><div><div className="eyebrow">UPGRADE YOUR WORKSPACE</div><h1>Premium plans</h1><p>Choose the payment-link capacity and tools that fit your business.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><SubscriptionPlans /></>}
          {view === "api-docs" && <><div className="welcome-row"><div><div className="eyebrow">DEVELOPER CENTRE</div><h1>API & Docs</h1><p>Manage API credentials and read the payment integration guide.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><MerchantTools section="api" activeTab="keys" onTabChange={() => {}} /></>}
          {view === "payment-links" && <><div className="welcome-row"><div><div className="eyebrow">SHAREABLE CHECKOUT</div><h1>Create payment link</h1><p>Generate and manage customer-specific payment instruction links.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><PaymentLinks /></>}
          {view === "webhooks" && <><div className="welcome-row"><div><div className="eyebrow">DEVELOPER INTEGRATIONS</div><h1>Webhooks</h1><p>Configure the URL and signing secret for your payment event receiver.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><WebhookSettings /></>}
          {view === "connect-merchant" && <ConnectMerchant />}
          {view === "bank-account" && <BankAccountTab />}
          {view === "payment-verification" && <PaymentVerification />}
          {view === "workspace-tools" && <WorkspaceUpgrades userName={user.displayName || ""} userEmail={user.email || ""} onOpenApiDocs={() => navigate("api-docs")} />}
          {view === "checkout-designs" && <><div className="welcome-row"><div><div className="eyebrow">CHECKOUT DESIGN STUDIO</div><h1>Checkout Designs</h1><p>Explore and select from 10 premium customer checkout themes.</p></div><button className="signout" onClick={() => navigate("overview")}><LayoutDashboard size={16}/> Overview</button></div><CheckoutDesignStudio /></>}

            </div>
          </div>
          <nav className="app-bottom-nav" aria-label="Mobile navigation">
            <button type="button" className={view === "overview" ? "active" : ""} onClick={() => navigate("overview")}><LayoutDashboard size={19}/><span>Home</span></button>
            <button type="button" className={view === "payment-links" ? "active" : ""} onClick={() => navigate("payment-links")}><Link2 size={19}/><span>Links</span></button>
            <button type="button" className={view === "payment-verification" ? "active" : ""} onClick={() => navigate("payment-verification")}><ClipboardCheck size={19}/><span>Verify</span></button>
            <button type="button" className={view === "api-docs" ? "active" : ""} onClick={() => navigate("api-docs")}><Code2 size={19}/><span>API</span></button>
            <button type="button" className={view === "bank-account" ? "active" : ""} onClick={() => navigate("bank-account")}><Landmark size={19}/><span>Profile</span></button>
          </nav>
        </section>
      )}
      <footer className="site-footer">
        <span>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</span>
        <nav aria-label="Policies and support">
          <a href="/policies">Policies</a>
          <a href="/support">Support</a>
        </nav>
      </footer>
    </main>
  );
}
