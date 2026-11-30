"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, getRedirectResult, type User } from "firebase/auth";
import { ArrowUpRight, BarChart3, Code2, CreditCard, KeyRound, LogOut, ShieldCheck, Webhook } from "lucide-react";
import { auth, firebaseReady, signInWithGoogle, signOutUser } from "@/lib/firebase";

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    getRedirectResult(auth).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Google sign-in could not be completed.");
    });
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
  }, []);

  async function handleGoogleSignIn() {
    setError("");
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start Google sign-in.");
    }
  }

  const cards = [
    { label: "Payments", detail: "Payment activity will appear here", icon: CreditCard },
    { label: "API credentials", detail: "Manage your gateway API keys", icon: KeyRound },
    { label: "Webhooks", detail: "Configure event notifications", icon: Webhook },
    { label: "Analytics", detail: "View transaction summaries", icon: BarChart3 }
  ];

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></a>
        <span className="status"><i /> Developer preview</span>
      </header>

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
            <h2>Welcome back</h2>
            <p>Sign in to open your merchant console.</p>
            <button className="google-button" onClick={handleGoogleSignIn} disabled={!firebaseReady || loading}>
              <span className="google-g">G</span> Continue with Google <ArrowUpRight size={16} />
            </button>
            {!firebaseReady && <p className="hint">Add Firebase settings to .env.local to enable sign-in.</p>}
            {error && <p className="error">{error}</p>}
            <div className="secure-note"><ShieldCheck size={14} /> Authentication powered by Firebase</div>
          </div>
        </section>
      ) : (
        <section className="dashboard">
          <div className="welcome-row">
            <div><div className="eyebrow">MERCHANT CONSOLE</div><h1>Welcome, {user.displayName || user.email || "Merchant"}</h1><p>Your workspace is ready to configure.</p></div>
            <button className="signout" onClick={() => signOutUser()}><LogOut size={16} /> Sign out</button>
          </div>
          <div className="profile-card">
            {user.photoURL && <img src={user.photoURL} alt="" className="avatar" />}
            <div><strong>{user.displayName || "Merchant account"}</strong><p>{user.email}</p><small>Firebase UID: {user.uid}</small></div>
            <span className="connected">Signed in</span>
          </div>
          <div className="grid">
            {cards.map(({ label, detail, icon: Icon }) => <article className="metric-card" key={label}><div className="card-icon"><Icon size={19} /></div><h3>{label}</h3><p>{detail}</p><span className="coming">Setup required</span></article>)}
          </div>
          <div className="notice"><ShieldCheck size={18} /><div><strong>Payment processing is not enabled</strong><p>This preview does not collect or move money. Connect an approved provider integration and complete required security and compliance checks before production.</p></div></div>
        </section>
      )}
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
