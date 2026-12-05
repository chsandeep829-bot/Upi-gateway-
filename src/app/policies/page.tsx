import Link from "next/link";

const items = [
  { title: "Terms & Conditions", description: "Rules for using UPI Gateway and your responsibilities.", href: "/policies/terms-and-conditions" },
  { title: "Privacy Policy", description: "How account, merchant and notification information is handled.", href: "/policies/privacy-policy" },
  { title: "Refund & Cancellation Policy", description: "Refund eligibility, subscription cancellation and review process.", href: "/policies/refund-cancellation-policy" },
  { title: "Payment Policy", description: "Accepted payment methods, payment steps and confirmation rules.", href: "/policies/payment-policy" },
  { title: "Shipping / Delivery Policy", description: "How digital products and subscriptions are delivered.", href: "/policies/shipping-delivery-policy" }
];

export default function PoliciesPage() {
  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></Link>
        <Link className="signout" href="/">Back to home</Link>
      </header>
      <article className="policy-page">
        <div className="eyebrow">UPI GATEWAY · CUSTOMER INFORMATION</div>
        <h1>Policies</h1>
        <p className="policy-intro">Read the policies that explain how UPI Gateway works, how information is handled and how payments and digital services are managed.</p>
        <div className="policy-updated">Choose a policy to read the full details.</div>
        <div className="policy-index-list">
          {items.map(item => (
            <Link className="policy-index-item" href={item.href} key={item.href}>
              <span><strong>{item.title}</strong><small>{item.description}</small></span>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
        <Link className="policy-back" href="/">← Return to UPI Gateway</Link>
      </article>
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
