import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { handlePaymentWebhook } from "@/lib/webhook-intake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || "";
  const providerCode = process.env.PAYMENT_PROVIDER_CODE || "";
  if (!secret.trim() || !providerCode.trim()) {
    return NextResponse.json({ error: "Webhook configuration absent" }, { status: 503 });
  }
  try {
    const response = await handlePaymentWebhook(request, {
      secret,
      providerCode,
      db: () => getTurso() as unknown as Exclude<Parameters<typeof handlePaymentWebhook>[1]["db"], Function>
    });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Payment webhook intake failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not record webhook event" }, { status: 500 });
  }
}
