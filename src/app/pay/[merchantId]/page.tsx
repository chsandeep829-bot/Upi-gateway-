import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";

export default async function PaymentDetailsPage({ params }: { params: Promise<{ merchantId: string }> }) {
  const { merchantId } = await params;
  const result = await getTurso().execute({
    sql: "SELECT public_merchant_id, upi_id, payment_merchant_name FROM merchants WHERE public_merchant_id = ? LIMIT 1",
    args: [merchantId]
  });
  const merchant = result.rows[0];

  if (!merchant || !merchant.upi_id || !merchant.payment_merchant_name) {
    return <main className="shell"><section className="payment-not-found"><h1>Payment details unavailable</h1><p>This merchant has not published complete UPI details, or the link is incorrect.</p></section></main>;
  }

  return (
    <main className="shell">
      <section className="payment-page">
        <div className="payment-page-brand"><span className="payment-page-brand-mark">U</span><span>UPI Gateway</span></div>
        <div className="eyebrow">MERCHANT PAYMENT DETAILS</div>
        <h1>{String(merchant.payment_merchant_name)}</h1>
        <p className="payment-page-sub">Use the details below to identify this merchant in your UPI app. Always verify the recipient name and UPI ID in your payment app before proceeding.</p>
        <div className="payment-detail"><span>Merchant name</span><strong>{String(merchant.payment_merchant_name)}</strong></div>
        <div className="payment-detail"><span>Merchant ID</span><strong>{String(merchant.public_merchant_id)}</strong></div>
        <div className="payment-detail"><span>UPI ID</span><strong>{String(merchant.upi_id)}</strong></div>
        <div className="payment-disclaimer"><strong>Important:</strong> This page only displays merchant-provided information. It does not initiate a payment, confirm a transaction, or prove that funds have been received. Check payment status independently with your bank or UPI app.</div>
      </section>
    </main>
  );
}
