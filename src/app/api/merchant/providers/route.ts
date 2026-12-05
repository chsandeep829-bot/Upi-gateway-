import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { encryptSecret } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

const ALLOWED_MERCHANT_APPS = new Set(["phonepe_business", "google_pay_business", "bharatpe_business", "paytm_business"]);

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  const status = message === "UNAUTHORIZED" ? 401 : 400;
  return NextResponse.json({ error: status === 401 ? "Please sign in again." : message }, { status });
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const result = await getTurso().execute({
      sql: "SELECT provider_code, display_name, status, updated_at, CASE WHEN credentials_ciphertext IS NULL THEN 0 ELSE 1 END AS configured FROM provider_connections WHERE merchant_uid = ? AND provider_code IN ('phonepe_business','google_pay_business','bharatpe_business','paytm_business') ORDER BY display_name",
      args: [identity.uid]
    });
    return NextResponse.json({ providers: result.rows });
  } catch (error) { return fail(error); }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord({ uid: identity.uid, email: identity.email, name: identity.name });
    const body = await request.json() as { providerCode?: unknown; displayName?: unknown; credentials?: unknown };
    const providerCode = typeof body.providerCode === "string" ? body.providerCode.trim().toLowerCase() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
    if (!ALLOWED_MERCHANT_APPS.has(providerCode)) throw new Error("Choose PhonePe Business, Google Pay for Business, BharatPe or Paytm for Business.");
    if (displayName.length < 2) throw new Error("Business provider name must contain at least 2 characters.");
    if (!body.credentials || typeof body.credentials !== "object" || Array.isArray(body.credentials)) throw new Error("Merchant details must be a JSON object.");
    const credentials = body.credentials as Record<string, unknown>;
    const businessName = typeof credentials.businessName === "string" ? credentials.businessName.trim().slice(0, 120) : "";
    const upiId = typeof credentials.upiId === "string" ? credentials.upiId.trim().toLowerCase() : "";
    const merchantId = typeof credentials.merchantId === "string" ? credentials.merchantId.trim().slice(0, 120) : "";
    if (!businessName) throw new Error("Business name is required.");
    if (!merchantId || merchantId.length < 2) throw new Error("Merchant ID is required.");
    if (!/^[\w.-]{2,256}@[\w.-]{2,64}$/.test(upiId)) throw new Error("Enter a valid merchant UPI ID.");
    const serialized = JSON.stringify({ businessName, merchantId, upiId });
    const ciphertext = encryptSecret(serialized);
    await getTurso().execute({
      sql: `INSERT INTO provider_connections (id, merchant_uid, provider_code, display_name, status, credentials_ciphertext, credentials_key_version)
            VALUES (?, ?, ?, ?, 'pending', ?, 1)
            ON CONFLICT(merchant_uid, provider_code) DO UPDATE SET
              display_name = excluded.display_name,
              status = 'pending',
              credentials_ciphertext = excluded.credentials_ciphertext,
              credentials_key_version = 1,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      args: [randomUUID(), identity.uid, providerCode, displayName, ciphertext]
    });
    await recordAuditEvent(identity.uid, identity.uid, "merchant.details_saved", { providerCode });
    return NextResponse.json({ ok: true, status: "pending", message: "Merchant business details encrypted and saved. This does not establish a payment-gateway integration or verify payment settlement." });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { providerCode?: unknown };
    const providerCode = typeof body.providerCode === "string" ? body.providerCode.trim().toLowerCase() : "";
    if (!ALLOWED_MERCHANT_APPS.has(providerCode)) throw new Error("Choose a valid saved merchant account.");
    const result = await getTurso().execute({
      sql: "DELETE FROM provider_connections WHERE merchant_uid = ? AND provider_code = ?",
      args: [identity.uid, providerCode]
    });
    if (result.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "merchant.details_removed", { providerCode });
    return NextResponse.json({ ok: true, changes: Number(result.rowsAffected) });
  } catch (error) { return fail(error); }
}
