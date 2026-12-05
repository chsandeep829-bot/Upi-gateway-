import "server-only";

export const ADMIN_EMAIL = "chsandeep829@gmail.com";

export function isAdminIdentity(identity: { email?: string | null; email_verified?: boolean }) {
  return String(identity.email || "").trim().toLowerCase() === ADMIN_EMAIL;
}
