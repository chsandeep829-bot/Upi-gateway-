import Link from "next/link";
import { notFound } from "next/navigation";

const supportEmail = "ChSandeep829@gmail.com";

const policies = {
  "terms-and-conditions": {
    title: "Terms & Conditions",
    intro: "Rules for accessing and using UPI Gateway.",
    sections: [
      ["1. About the service", "UPI Gateway provides software tools for creating payment links, displaying UPI payment instructions, managing merchant settings and viewing payment-related records. Unless a separate written agreement says otherwise, UPI Gateway is a software interface and is not a bank, payment system operator, payment aggregator or payment service provider."],
      ["2. Eligibility and accounts", "You must be legally able to enter into a binding agreement to use the service. Keep your account details accurate, protect your sign-in credentials and notify us promptly if you believe your account has been accessed without permission. You are responsible for activity carried out through your account."],
      ["3. Merchant responsibilities", "Merchants are responsible for their products and services, customer communications, pricing, taxes, invoices, refunds, fulfilment, legal compliance and the accuracy of their payment instructions. You must only connect accounts and payment identifiers that you are authorised to use."],
      ["4. Payment status and verification", "A generated QR code, UPI app redirect, screenshot, customer statement or device notification is not by itself conclusive proof that funds have settled. Payment records may be pending or require manual review. Do not treat an order as paid or deliver goods solely because a customer shows a screenshot or a notification. Confirm receipt through your bank or an authorised payment provider before fulfilment."],
      ["5. Acceptable use", "Do not use the service for unlawful transactions, fraud, misleading payment requests, prohibited goods or services, money laundering, unauthorised access, interference with the platform or infringement of another person's rights. We may restrict or suspend access where reasonably necessary for security, legal compliance or service integrity."],
      ["6. Availability and changes", "We may update, suspend or discontinue features for maintenance, security, legal or operational reasons. We aim to keep the service available but do not guarantee uninterrupted or error-free operation."],
      ["7. Plans and fees", "Any plan limits, prices, billing periods and included features are shown at the time of purchase. Paid features are activated after the applicable payment is confirmed. Taxes or third-party charges may apply where stated."],
      ["8. Limitation of liability", "To the extent permitted by applicable law, UPI Gateway is provided on an as-available basis. We are not responsible for a bank, UPI app, network, payment provider, merchant, customer or other third party, or for losses caused by inaccurate payment details, unconfirmed payments, delayed bank processing or merchant fulfilment. Nothing in these terms excludes liability that cannot legally be excluded."],
      ["9. Suspension and termination", "You may stop using the service at any time. We may suspend or terminate access for a material breach, security risk, suspected unlawful activity or where required by law. Provisions that by their nature should continue will survive termination."],
      ["10. Governing law and contact", "These terms are governed by the laws of India, subject to applicable consumer-protection and other mandatory laws. Contact us at " + supportEmail + " with questions or complaints."]
    ]
  },
  "privacy-policy": {
    title: "Privacy Policy",
    intro: "How information is collected, used, stored and protected.",
    sections: [
      ["1. Information we may collect", "Depending on the features you use, we may process account information such as your name and email address; merchant profile details such as business name, website and UPI ID; payment-link and order details such as amount, order reference, status and timestamps; support messages; and technical information needed to operate and secure the service."],
      ["2. Payment and banking credentials", "UPI Gateway does not ask you to provide your UPI PIN, bank password, card PIN or one-time password. Never share these secrets with us or with anyone claiming to provide support. Payments are initiated in the UPI app or payment service you choose; that provider handles its own authentication and transaction processing."],
      ["3. Notification information", "If you voluntarily connect and enable the Android Notification Forwarder, notification content from the apps you select may be sent to the service for payment-event review. Only enable sources you are authorised to share. A forwarded notification is not independently verified bank settlement evidence and may be inaccurate or incomplete."],
      ["4. How we use information", "We use information to create and maintain accounts, provide dashboard and payment-link features, display order records, support payment reconciliation, secure the platform, prevent misuse, respond to support requests and meet legal obligations."],
      ["5. Sharing", "We may share the minimum information necessary with infrastructure, authentication, database, storage and other service providers that help operate the platform; with a payment provider or bank when you choose to use its service; with professional advisers where necessary; or with authorities when required by law. We do not sell personal information."],
      ["6. Retention and security", "We retain information for as long as reasonably needed for the purposes described here, including operational, security, accounting and legal requirements. We use reasonable technical and organisational safeguards, but no internet service can guarantee absolute security."],
      ["7. Your choices and rights", "You can keep your profile information accurate, stop using optional notification forwarding, revoke connected device access where that feature is available, and contact us to request access, correction or deletion. Some records may need to be retained to meet legal, security or dispute-resolution obligations."],
      ["8. Children", "The service is intended for people who can legally enter into the relevant agreement. A person who is not legally eligible should not create an account or use paid features."],
      ["9. Changes and contact", "We may update this policy when our practices or legal obligations change. The updated version will be posted here with a revised date. Privacy questions can be sent to " + supportEmail + "."]
    ]
  },
  "refund-cancellation-policy": {
    title: "Refund & Cancellation Policy",
    intro: "Refund eligibility and how to request cancellation or a review.",
    sections: [
      ["1. Digital subscriptions and services", "UPI Gateway plans provide access to digital software features. Once a paid plan has been activated or a digital feature has been made available, fees are generally non-refundable for a change of mind, non-use or partial use, except where applicable law requires otherwise."],
      ["2. Duplicate or incorrect charges", "If you believe you were charged more than once for the same order, paid the wrong amount because of a platform error, or were charged but the purchased plan was not activated, contact support with the order reference, payment date, amount and a brief explanation. Do not send your UPI PIN, OTP or banking password."],
      ["3. Refund review", "We will review the available order records and may ask for reasonable supporting information. Where a refund is approved, it will normally be sent through the original payment route or another lawful method agreed with you. The time taken for the amount to appear depends on the bank or payment provider."],
      ["4. Cancellation and renewal", "You may request cancellation of a subscription or future renewal by contacting support or using the available account controls. Cancellation stops future renewal where applicable; it does not automatically refund a period already paid for. If a plan is a one-time purchase, cancellation does not reverse a completed purchase."],
      ["5. Payment disputes", "A customer screenshot or notification alone does not establish that payment settled. If money appears debited but the order remains pending, first check the transaction status with your bank or UPI app and contact us with the order reference. We will review the records and explain the next steps."],
      ["6. Contact", "Submit refund or cancellation requests to " + supportEmail + ". Include your registered email and order reference. We aim to acknowledge requests within a reasonable time."]
    ]
  },
  "payment-policy": {
    title: "Payment Policy",
    intro: "Accepted payment methods and how payment requests are handled.",
    sections: [
      ["1. Payment methods", "Where enabled at checkout, customers can pay using UPI apps by scanning a QR code or opening a UPI payment intent. The available method is displayed on the checkout page and depends on the customer's bank, UPI app and network."],
      ["2. Payment process", "The checkout page displays the amount, recipient payment details and order reference. The customer must verify the recipient and amount in their UPI app before authorising payment. The bank or UPI app processes the transaction under its own terms and limits."],
      ["3. Confirmation", "A return from a UPI app, screenshot, SMS or notification does not guarantee successful settlement. An order may remain pending until the merchant confirms the credit through their bank or an authorised provider. UPI Gateway may display payment-related records for review, but a notification-based record must not be represented as independently verified settlement."],
      ["4. Incorrect details and failed payments", "Check the recipient UPI ID and amount before approving. If a transaction fails, is pending or is debited without the order being confirmed, contact your bank or UPI app and provide the order reference to support. Do not pay again until you have checked the first transaction status."],
      ["5. Pricing and currency", "Prices and plan charges are displayed before payment. Unless stated otherwise, platform prices are shown in Indian Rupees (INR). Any applicable taxes or charges will be shown where available."],
      ["6. Security", "Never disclose your UPI PIN, OTP, card PIN or bank password to UPI Gateway or a merchant. Approve a payment only inside your trusted UPI app after checking the details."]
    ]
  },
  "shipping-delivery-policy": {
    title: "Shipping / Delivery Policy",
    intro: "Delivery of digital products, account access and subscriptions.",
    sections: [
      ["1. Digital delivery only", "UPI Gateway sells or provides digital access to software features and subscriptions. We do not ship physical goods through this service."],
      ["2. Delivery method", "After the applicable payment is confirmed, the purchased plan or digital feature is activated on the account associated with the checkout or registered email. Access is provided through the UPI Gateway website or dashboard."],
      ["3. Delivery time", "Activation is normally processed after payment confirmation. Bank or UPI processing delays, incomplete payment details, technical interruptions or a manual review may delay activation."],
      ["4. Not received?", "If your payment is confirmed but the plan or feature is not available, contact " + supportEmail + " with your registered email, order reference, amount and payment date. Do not send confidential banking credentials."],
      ["5. Access requirements", "You are responsible for having a compatible device, internet connection and access to the email account used for registration. Subscription access may end or change when the paid term expires or the subscription is cancelled."]
    ]
  },
  "contact-us": {
    title: "Contact Us",
    intro: "Reach the UPI Gateway support team for account, payment or policy questions.",
    sections: [
      ["Customer support email", supportEmail],
      ["What to include", "For faster assistance, include your registered email address, order reference (if applicable), payment date, amount and a clear description of the issue. Never include your UPI PIN, OTP, bank password, card PIN or full card details."],
      ["Payment-related help", "If money has been debited but an order is pending, check the transaction in your UPI app or bank account first. Contact your bank or UPI app for transaction-level assistance and email us the order reference so we can review the platform record."],
      ["Response time", "We aim to acknowledge support requests within a reasonable time. Resolution may depend on information from your bank, UPI app or other service provider."]
    ]
  }
} as const;

type PolicySlug = keyof typeof policies;

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(slug in policies)) notFound();
  const policy = policies[slug as PolicySlug];

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">U</span><span>UPI<span className="muted"> Gateway</span></span></Link>
        <Link className="signout" href="/">Back to home</Link>
      </header>
      <article className="policy-page">
        <div className="eyebrow">UPI GATEWAY · CUSTOMER INFORMATION</div>
        <h1>{policy.title}</h1>
        <p className="policy-intro">{policy.intro}</p>
        <p className="policy-updated">Last updated: 6 December 2026</p>
        {policy.sections.map(([heading, body]) => (
          <section className="policy-section" key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        <div className="policy-contact">Need help? <a href={`mailto:${supportEmail}`}>{supportEmail}</a></div>
        <Link className="policy-back" href="/">← Return to UPI Gateway</Link>
      </article>
      <footer>© {new Date().getFullYear()} UPI Gateway · Secure merchant tooling</footer>
    </main>
  );
}
