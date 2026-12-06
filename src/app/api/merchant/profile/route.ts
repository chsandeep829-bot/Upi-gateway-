import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ProfileInput = {
  businessName?: unknown;
  contactName?: unknown;
  contactEmail?: unknown;
  website?: unknown;
  upiId?: unknown;
  merchantId?: unknown;
  paymentMerchantName?: unknown;
};

function validate(input: ProfileInput) {
  const businessName = typeof input.businessName === "string" ? input.businessName.trim() : "";
  const contactName = typeof input.contactName === "string" ? input.contactName.trim().slice(0, 120) : "";
  const contactEmail = typeof input.contactEmail === "string" ? input.contactEmail.trim().slice(0, 254) : "";
  const website = typeof input.website === "string" ? input.website.trim().slice(0, 500) : "";
  if (businessName.length < 2 || businessName.length > 100) throw new Error("Business name is required and must contain 2–100 characters.");
  if (contactName.length < 2) throw new Error("Contact person name is required and must contain 2–120 characters.");
  if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new Error("A valid contact email address is required.");
  const upiId = typeof input.upiId === "string" ? input.upiId.trim() : "";
  const merchantId = typeof input.merchantId === "string" ? input.merchantId.trim() : "";
  const paymentMerchantName = typeof input.paymentMerchantName === "string" ? input.paymentMerchantName.trim() : "";
  if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) throw new Error("A valid merchant UPI ID is required, such as name@bank.");
  if (merchantId && !/^[A-Za-z0-9_-]{3,40}$/.test(merchantId)) throw new Error("Merchant ID must be 3–40 letters, numbers, underscores or hyphens.");
  if (paymentMerchantName.length < 2 || paymentMerchantName.length > 100) throw new Error("Merchant display name is required and must contain 2–100 characters.");
  if (website) {
    let parsed: URL;
    try { parsed = new URL(website); } catch { throw new Error("Website must be a valid URL."); }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Website must use HTTP or HTTPS.");
  }
  return { businessName, contactName, contactEmail, website, upiId, merchantId, paymentMerchantName };
}

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  const status = message === "UNAUTHORIZED" ? 401 : 400;
  return NextResponse.json({ error: status === 401 ? "Please sign in again." : message }, { status });
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT uid, business_name, contact_name, contact_email, website, upi_id, public_merchant_id, payment_merchant_name, country, currency, onboarding_status FROM merchants WHERE uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ profile: null }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    return NextResponse.json({ profile: {
      uid: String(row.uid),
      businessName: String(row.business_name),
      contactName: String(row.contact_name),
      contactEmail: String(row.contact_email),
      website: String(row.website),
      upiId: String(row.upi_id || ""),
      merchantId: String(row.public_merchant_id || ""),
      paymentMerchantName: String(row.payment_merchant_name || ""),
      country: String(row.country),
      currency: String(row.currency),
      onboardingStatus: String(row.onboarding_status) as "profile_incomplete" | "profile_complete"
    }}, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as ProfileInput;
    const profile = validate(body);
    const onboardingStatus = profile.businessName.length >= 2 && profile.upiId.length > 0 && profile.paymentMerchantName.length >= 2 ? "profile_complete" : "profile_incomplete";
    await getTurso().execute({
      sql: `INSERT INTO merchants (uid, business_name, contact_name, contact_email, website, upi_id, public_merchant_id, payment_merchant_name, country, currency, onboarding_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'IN', 'INR', ?)
            ON CONFLICT(uid) DO UPDATE SET
              business_name = excluded.business_name,
              contact_name = excluded.contact_name,
              contact_email = excluded.contact_email,
              website = excluded.website,
              upi_id = excluded.upi_id,
              public_merchant_id = excluded.public_merchant_id,
              payment_merchant_name = excluded.payment_merchant_name,
              onboarding_status = excluded.onboarding_status,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [identity.uid, profile.businessName, profile.contactName, profile.contactEmail || identity.email || "", profile.website, profile.upiId, profile.merchantId, profile.paymentMerchantName, onboardingStatus]
    });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) { return errorResponse(error); }
}
