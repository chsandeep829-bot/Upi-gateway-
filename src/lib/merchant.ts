import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

export type MerchantProfile = {
  uid: string;
  businessName: string;
  contactName: string;
  contactEmail: string;
  website: string;
  country: string;
  currency: string;
  onboardingStatus: "profile_incomplete" | "profile_complete";
};

function requireDb() {
  if (!db) throw new Error("Firebase Firestore is not configured.");
  return db;
}

export async function getMerchantProfile(uid: string): Promise<MerchantProfile | null> {
  const snapshot = await getDoc(doc(requireDb(), "merchants", uid));
  return snapshot.exists() ? snapshot.data() as MerchantProfile : null;
}

export async function saveMerchantProfile(profile: MerchantProfile) {
  const ref = doc(requireDb(), "merchants", profile.uid);
  const existing = await getDoc(ref);
  await setDoc(ref, {
    ...profile,
    ...(existing.exists() ? {} : { createdAt: serverTimestamp() }),
    updatedAt: serverTimestamp()
  }, { merge: true });
}
