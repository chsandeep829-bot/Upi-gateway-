"use client";

export default function SandboxUpiButton({ upiUri }: { upiUri: string }) {
  return (
    <section className="sandbox-upi-action">
      <a className="primary-button" href={upiUri} aria-label="Open UPI payment app">
        Open UPI app
      </a>
      <p className="sandbox-upi-caption">Your UPI app will show the payee and amount for you to review.</p>
    </section>
  );
}
