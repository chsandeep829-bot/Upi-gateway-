"use client";

import { auth } from "@/lib/firebase";

export type MerchantProfile = {
  uid: string;
  businessName: string;
  contactName: string;
  contactEmail: string;
  website: string;
  upiId: string;
  merchantId: string;
  paymentMerchantName: string;
  country: string;
  currency: string;
  onboardingStatus: "profile_incomplete" | "profile_complete";
};

async function request<T>(method: "GET" | "PUT", body?: MerchantProfile): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/profile", {
    method,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Merchant profile request failed.");
  return payload as T;
}

export async function getMerchantProfile(_uid: string): Promise<MerchantProfile | null> {
  const result = await request<{ profile: MerchantProfile | null }>("GET");
  return result.profile;
}

export async function saveMerchantProfile(profile: MerchantProfile): Promise<void> {
  await request<{ ok: true }>("PUT", profile);
}
