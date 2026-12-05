import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await verifyFirebaseBearer(request);
    const base = (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    return NextResponse.json({
      intakeUrl: `${base}/api/webhooks/payments`,
      providerConfigured: Boolean((process.env.PAYMENT_PROVIDER_CODE || "").trim()),
      providerCode: (process.env.PAYMENT_PROVIDER_CODE || "").trim() || null,
      secretConfigured: Boolean((process.env.PAYMENT_WEBHOOK_SECRET || "").trim())
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load webhook settings." }, { status: unauthorized ? 401 : 500 });
  }
}
