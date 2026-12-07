import { notFound } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ContributionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(slug)) notFound();
  const result = await getTurso().execute({
    sql: "SELECT title, upi_id, payee_name FROM contribution_campaigns WHERE public_slug=? AND active=1 LIMIT 1",
    args: [slug]
  });
  const row = result.rows[0];
  if (!row) notFound();
  const upiId = String(row.upi_id);
  const payeeName = String(row.payee_name);
  const title = String(row.title);
  const uri = "upi://pay?pa=" + encodeURIComponent(upiId) + "&pn=" + encodeURIComponent(payeeName) + "&cu=INR&tn=" + encodeURIComponent(title + " MBG-SUPPORT");
  return <main className="shell"><section className="payment-page" style={{maxWidth:520,margin:"40px auto",textAlign:"center"}}>
    <div className="payment-page-brand"><span className="payment-page-brand-mark">U</span><span>UPI Gateway</span></div>
    <div className="eyebrow">PUBLIC CONTRIBUTION</div>
    <h1>{title}</h1>
    <p className="payment-page-sub">Choose any amount in your UPI app and contribute securely to {payeeName}.</p>
    <div style={{display:"inline-block",background:"#fff",padding:14,borderRadius:16,margin:"16px auto"}}><QRCodeSVG value={uri} size={248} level="H" /></div>
    <div className="payment-detail"><span>Recipient</span><strong>{payeeName}</strong></div>
    <div className="payment-detail"><span>UPI ID</span><strong>{upiId}</strong></div>
    <div className="payment-detail"><span>Contribution reference</span><strong>MBG-SUPPORT</strong></div>
    <p className="payment-page-sub" style={{marginTop:18}}>Scan the QR code, enter your contribution amount in your UPI app, verify the recipient, and complete the payment.</p>
    <p className="payment-disclaimer">This page does not collect or confirm payment details. Your bank or UPI app is the source of truth for completed transfers. The shared reference MBG-SUPPORT groups contributions; it does not uniquely identify an individual payment.</p>
  </section></main>;
}
