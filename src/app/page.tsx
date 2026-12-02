"use client";

import { FormEvent, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { getMerchantProfile, saveMerchantProfile, type MerchantProfile } from "@/lib/merchant";
import { ArrowUpRight, BarChart3, Code2, CreditCard, KeyRound, LogOut, ShieldCheck, Webhook, Eye, EyeOff, Menu, X, UserRound, Settings, FolderOpen, Activity, LayoutDashboard } from "lucide-react";
import { auth, firebaseReady, loginWithEmail, registerWithEmail, signInWithGoogle, signOutUser } from "@/lib/firebase";
import MerchantTools from "@/components/merchant-tools";

type AuthMode = "login" | "register";

function friendlyAuthError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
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
  const [merchant, setMerchant] = useState<MerchantProfile | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [website, setWebsite] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeToolTab, setActiveToolTab] = useState<"keys" | "providers" | "webhooks">("keys");

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser) {
        getMerchantProfile(currentUser.uid).then((profile) => {
          setMerchant(profile);
          if (profile) {
            setBusinessName(profile.businessName);
            setWebsite(profile.website);
          }
        }).catch((err) => {
          const detail = err instanceof Error ? err.message : "Unknown server error.";
          setProfileMessage(`Profile service error: ${detail}`);
        });
      } else {
        setMerchant(null);
        setBusinessName("");
        setWebsite("");
      }
    });
  }, []);

  function changeMode(next: AuthMode) {
    setMode(next);
    setError("");
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") await registerWithEmail(name, email, password);
      else await loginWithEmail(email, password);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setProfileBusy(true);
    setProfileMessage("");
    try {
      const profile: MerchantProfile = { uid: user.uid, businessName: businessName.trim(), contactName: user.displayName || "", contactEmail: user.email || "", website: website.trim(), country: "IN", currency: "INR", onboardingStatus: businessName.trim().length >= 2 ? "profile_complete" : "profile_incomplete" };
      await saveMerchantProfile(profile);
      setMerchant(profile);
      setProfileMessage("Merchant profile saved.");
    } catch (err) { setProfileMessage(err instanceof Error ? err.message : "Could not save profile. Check Turso and server environment settings."); }
    finally { setProfileBusy(false); }
  }

  async function handleGoogleSignIn() {
    setError("");
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    }
  }

  const cards = [
    { label: "Payments", detail: "Payment activity will appear here", icon: CreditCard },
    { label: "API credentials", detail: "Manage your gateway API keys", icon: KeyRound },
    { label: "Webhooks", detail: "Configure event notifications", icon: Webhook },
    { label: "Analytics", detail: "View transaction summaries", icon: BarChart3 }
  ];

  if (loading) return <main className="shell"><div className="loading-screen">Loading your secure workspace…</div></main>;

  return (
    <main className="shell">
      <header className="topbar">
        {user && <button className="menu-trigger" type="button" aria-label="Open navigation menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={19} /></button>}
        <a className="brand" href="#"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></a>
        <span className="status"><i /> Developer preview</span>
      </header>
      {user && menuOpen && <>
        <button className="drawer-backdrop" aria-label="Close navigation menu" onClick={() => setMenuOpen(false)} />
        <nav className="app-drawer" aria-label="Merchant navigation">
          <div className="drawer-title">UPI Gateway<span>MERCHANT WORKSPACE</span></div>
          <button type="button" onClick={() => { setMenuOpen(false); document.getElementById("dashboard-overview")?.scrollIntoView({ behavior: "smooth" }); }}><LayoutDashboard size={17}/> Overview</button>
          <button type="button" onClick={() => { setMenuOpen(false); document.getElementById("merchant-profile")?.scrollIntoView({ behavior: "smooth" }); }}><UserRound size={17}/> Business profile</button>
          <div className="drawer-label">DEVELOPER TOOLS</div>
          <button type="button" onClick={() => { setActiveToolTab("keys"); setMenuOpen(false); document.getElementById("integration-management")?.scrollIntoView({ behavior: "smooth" }); }}><KeyRound size={17}/> API credentials</button>
          <button type="button" onClick={() => { setActiveToolTab("providers"); setMenuOpen(false); document.getElementById("integration-management")?.scrollIntoView({ behavior: "smooth" }); }}><ShieldCheck size={17}/> Payment providers</button>
          <button type="button" onClick={() => { setActiveToolTab("webhooks"); setMenuOpen(false); document.getElementById("integration-management")?.scrollIntoView({ behavior: "smooth" }); }}><Webhook size={17}/> Webhooks</button>
          <button type="button" onClick={() => { setMenuOpen(false); document.getElementById("private-files")?.scrollIntoView({ behavior: "smooth" }); }}><FolderOpen size={17}/> Private files</button>
          <button type="button" onClick={() => { setMenuOpen(false); document.getElementById("transactions")?.scrollIntoView({ behavior: "smooth" }); }}><CreditCard size={17}/> Transactions</button>
          <button type="button" onClick={() => { setMenuOpen(false); document.getElementById("security-activity")?.scrollIntoView({ behavior: "smooth" }); }}><Activity size={17}/> Security activity</button>
          <div className="drawer-footer"><ShieldCheck size={15}/> Secure merchant workspace</div>
          <button type="button" onClick={() => setMenuOpen(false)}><X size={17}/> Close menu</button>
        </nav>
      </>}

      {!user ? (
        <section className="auth-layout">
          <div className="intro">
            <div className="eyebrow"><ShieldCheck size={15} /> MERCHANT DEVELOPER PLATFORM</div>
            <h1>Payments infrastructure,<br /><span>made simpler.</span></h1>
            <p>Connect your own payment-provider account and manage payment integrations, API credentials and webhook events in one place.</p>
            <div className="feature-line"><Code2 size={18} /> API-first merchant tools</div>
            <div className="feature-line"><Webhook size={18} /> Event-driven notifications</div>
          </div>

          <div className="login-card">
            <div className="login-icon"><KeyRound size={23} /></div>
            <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
            <p>{mode === "login" ? "Sign in to open your merchant console." : "Register to create your merchant workspace."}</p>

            <div className="auth-tabs">
              <button type="button" className={mode === "login" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("login")}>Login</button>
              <button type="button" className={mode === "register" ? "auth-tab active" : "auth-tab"} onClick={() => changeMode("register")}>Create account</button>
            </div>

            <form className="auth-form" onSubmit={handleEmailSubmit}>
              {mode === "register" && (
                <label className="field-label">Full name
                  <input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" required />
                </label>
              )}
              <label className="field-label">Email address
                <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
              </label>
              <label className="field-label">Password
                <span className="password-wrap">
                  <input type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" required />
                  <button type="button" className="password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                </span>
              </label>
              <button className="submit-button" type="submit" disabled={!firebaseReady || busy}>
                {busy ? "Please wait…" : mode === "login" ? "Sign in with email" : "Create account"} <ArrowUpRight size={16} />
              </button>
            </form>

            <div className="separator"><span>OR</span></div>
            <button className="google-button" onClick={handleGoogleSignIn} disabled={!firebaseReady || busy}>
              <span className="google-g">G</span> Continue with Google <ArrowUpRight size={16} />
            </button>

            {!firebaseReady && <p className="hint">Firebase configuration is missing. Add the NEXT_PUBLIC_FIREBASE values to your deployment environment.</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="secure-note"><ShieldCheck size={14} /> Authentication powered by Firebase</div>
          </div>
        </section>
      ) : (
        <section className="dashboard" id="dashboard-overview">
          <div className="welcome-row">
            <div><div className="eyebrow">MERCHANT CONSOLE</div><h1>Welcome, {user.displayName || user.email || "Merchant"}</h1><p>Your workspace is ready to configure.</p></div>
            <button className="signout" onClick={() => signOutUser()}><LogOut size={16} /> Sign out</button>
          </div>
          <section className="profile-setup" id="merchant-profile">
            <div><div className="eyebrow">MERCHANT ONBOARDING</div><h2>{merchant ? "Business profile" : "Set up your merchant profile"}</h2><p>This creates your workspace profile only. It does not activate payment processing or verify a business with a provider.</p></div>
            <form onSubmit={handleProfileSave} className="profile-form">
              <label className="field-label">Business / project name<input value={businessName} onChange={(event) => setBusinessName(event.target.value)} minLength={2} maxLength={100} required placeholder="Your business name" /></label>
              <label className="field-label">Website (optional)<input type="url" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://example.com" /></label>
              <div className="profile-meta"><span>Country: India</span><span>Currency: INR</span><span>Account: {user.email}</span></div>
              <button className="submit-button" type="submit" disabled={profileBusy}>{profileBusy ? "Saving…" : "Save merchant profile"}</button>
              {profileMessage && <p className="profile-message" role="status">{profileMessage}</p>}
            </form>
          </section>
          <div className="profile-card">
            {user.photoURL && <img src={user.photoURL} alt="" className="avatar" />}
            <div><strong>{user.displayName || "Merchant account"}</strong><p>{user.email}</p><small>Securely signed in with Firebase</small></div>
            <span className="connected">Signed in</span>
          </div>
          <div className="grid">
            {cards.map(({ label, detail, icon: Icon }) => <article className="metric-card" key={label}><div className="card-icon"><Icon size={19} /></div><h3>{label}</h3><p>{detail}</p><span className="coming">Setup required</span></article>)}
          </div>
          <MerchantTools activeTab={activeToolTab} onTabChange={setActiveToolTab} />
          <div className="notice"><ShieldCheck size={18} /><div><strong>Payment processing is not enabled</strong><p>This preview does not collect or move money. Connect an approved provider integration and complete required security and compliance checks before production.</p></div></div>
        </section>
      )}
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
