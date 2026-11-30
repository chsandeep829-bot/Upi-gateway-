import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

type ProfileInput = {
  businessName?: unknown;
  contactName?: unknown;
  contactEmail?: unknown;
  website?: unknown;
};

function validate(input: ProfileInput) {
  const businessName = typeof input.businessName === "string" ? input.businessName.trim() : "";
  const contactName = typeof input.contactName === "string" ? input.contactName.trim().slice(0, 120) : "";
  const contactEmail = typeof input.contactEmail === "string" ? input.contactEmail.trim().slice(0, 254) : "";
  const website = typeof input.website === "string" ? input.website.trim().slice(0, 500) : "";
  if (businessName.length < 2 || businessName.length > 100) throw new Error("Business name must contain 2–100 characters.");
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new Error("Enter a valid contact email.");
  if (website) {
    let parsed: URL;
    try { parsed = new URL(website); } catch { throw new Error("Website must be a valid URL."); }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Website must use HTTP or HTTPS.");
  }
  return { businessName, contactName, contactEmail, website };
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
      sql: "SELECT uid, business_name, contact_name, contact_email, website, country, currency, onboarding_status FROM merchants WHERE uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ profile: null });
    return NextResponse.json({ profile: {
      uid: String(row.uid),
      businessName: String(row.business_name),
      contactName: String(row.contact_name),
      contactEmail: String(row.contact_email),
      website: String(row.website),
      country: String(row.country),
      currency: String(row.currency),
      onboardingStatus: String(row.onboarding_status) as "profile_incomplete" | "profile_complete"
    }});
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as ProfileInput;
    const profile = validate(body);
    const onboardingStatus = profile.businessName.length >= 2 ? "profile_complete" : "profile_incomplete";
    await getTurso().execute({
      sql: `INSERT INTO merchants (uid, business_name, contact_name, contact_email, website, country, currency, onboarding_status)
            VALUES (?, ?, ?, ?, ?, 'IN', 'INR', ?)
            ON CONFLICT(uid) DO UPDATE SET
              business_name = excluded.business_name,
              contact_name = excluded.contact_name,
              contact_email = excluded.contact_email,
              website = excluded.website,
              onboarding_status = excluded.onboarding_status,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [identity.uid, profile.businessName, profile.contactName, profile.contactEmail || identity.email || "", profile.website, onboardingStatus]
    });
    return NextResponse.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}
