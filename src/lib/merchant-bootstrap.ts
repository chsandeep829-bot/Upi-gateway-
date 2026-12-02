import "server-only";

import { getTurso } from "@/lib/turso";

/**
 * API credentials belong to a merchant row. Create a minimal profile row on
 * first use so credential creation does not depend on visiting Business Profile.
 * This does not activate live payment processing or verify a merchant account.
 */
export async function ensureMerchantRecord(identity: {
  uid: string;
  email?: string;
  name?: string;
}) {
  const name = (identity.name?.trim() || identity.email?.split("@")[0] || "Merchant")
    .replace(/[\u0000-\u001f]/g, "")
    .slice(0, 100);
  const businessName = name.length >= 2 ? name : "Merchant";
  const contactEmail = identity.email?.trim() || `${identity.uid}@no-email.invalid`;

  await getTurso().execute({
    sql: `INSERT INTO merchants
      (uid, business_name, contact_name, contact_email, country, currency, onboarding_status)
      VALUES (?, ?, ?, ?, 'IN', 'INR', 'profile_incomplete')
      ON CONFLICT(uid) DO NOTHING`,
    args: [identity.uid, businessName, identity.name?.trim().slice(0, 120) || "", contactEmail]
  });
}
