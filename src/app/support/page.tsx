import Link from "next/link";

const email = "ChSandeep829@gmail.com";

export default function SupportPage() {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></Link>
        <Link className="signout" href="/">Back to home</Link>
      </header>
      <article className="policy-page">
        <div className="eyebrow">UPI GATEWAY · CUSTOMER CARE</div>
        <h1>Contact Support</h1>
        <p className="policy-intro">Need help with your account, payment link, subscription or an order? Contact our support team.</p>
        <section className="policy-section">
          <h2>Email support</h2>
          <p><a className="support-email" href={`mailto:${email}`}>{email}</a></p>
        </section>
        <section className="policy-section">
          <h2>What to include</h2>
          <p>For faster assistance, include your registered email address, order reference (if applicable), payment date, amount and a clear description of the issue. Never include your UPI PIN, OTP, bank password, card PIN or full card details.</p>
        </section>
        <section className="policy-section">
          <h2>Payment-related help</h2>
          <p>If money has been debited but an order is pending, check the transaction in your UPI app or bank account first. Contact your bank or UPI app for transaction-level assistance and email us the order reference so we can review the platform record. A screenshot or notification alone is not conclusive proof of settlement.</p>
        </section>
        <section className="policy-section">
          <h2>Response time</h2>
          <p>We aim to acknowledge support requests within a reasonable time. Resolution may depend on information from your bank, UPI app or another service provider.</p>
        </section>
        <Link className="policy-back" href="/">← Return to UPI Gateway</Link>
      </article>
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
