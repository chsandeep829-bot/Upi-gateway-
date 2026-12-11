"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,\n  signInWithCredential,
  sendPasswordResetEmail,
  signOut,
  updateProfile
} from "firebase/auth";

// Public Firebase web-app configuration. These values are not server credentials.
const firebaseConfig = {
  apiKey: "AIzaSyDsAwUplm90XLCh-n60XXF1Dz37w8akcYU",
  authDomain: "studio-3607214974-ad41a.firebaseapp.com",
  projectId: "studio-3607214974-ad41a",
  storageBucket: "studio-3607214974-ad41a.firebasestorage.app",
  messagingSenderId: "798171833576",
  appId: "1:798171833576:web:99eb4457fd8a96dc4d155d"
};

export const firebaseReady = true;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function requireAuth() {
  return auth;
}

export async function registerWithEmail(name: string, email: string, password: string) {
  const result = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
  if (name.trim()) await updateProfile(result.user, { displayName: name.trim() });
  return result.user;
}

export async function loginWithEmail(email: string, password: string) {
  return (await signInWithEmailAndPassword(requireAuth(), email.trim(), password)).user;
}

export async function sendPasswordReset(email: string) {
  await sendPasswordResetEmail(requireAuth(), email.trim());
}

export async function signInWithNativeGoogleIdToken(idToken: string) {\n  const credential = GoogleAuthProvider.credential(idToken);\n  return (await signInWithCredential(requireAuth(), credential)).user;\n}\n\nexport async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return (await signInWithPopup(requireAuth(), provider)).user;
}

export async function signOutUser() {
  await signOut(auth);
}
