import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const liveApiKey = process.env.ONE_RUPEE_LIVE_API_KEY;
  if (!liveApiKey || !/^UPI_GATEWAY_LIVE_[A-Za-z0-9_-]{30,80}$/.test(liveApiKey)) {
    return NextResponse.json({ error: "Checkout is not configured yet. Please try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const baseUrl = new URL(request.url).origin;
    const upstream = await fetch(`${baseUrl}/api/v1/live/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${liveApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `one-rupee-${randomUUID()}`
      },
      body: JSON.stringify({
        amountMinor: 100,
        currency: "INR",
        description: "₹1 payment",
        expiresInMinutes: 30
      }),
      cache: "no-store"
    });

    const data = await upstream.json().catch(() => ({})) as { order?: { checkoutUrl?: unknown }; error?: string };
    const checkoutUrl = data.order?.checkoutUrl;
    if (!upstream.ok || typeof checkoutUrl !== "string") {
      const status = upstream.status === 429 ? 429 : upstream.status === 409 ? 409 : 502;
      return NextResponse.json({ error: status === 429 ? "Too many checkout attempts. Please wait a moment." : "Unable to create a checkout right now. Please try again later." }, { status, headers: { "Cache-Control": "no-store" } });
    }

    const parsed = new URL(checkoutUrl);
    if (parsed.origin !== baseUrl || !parsed.pathname.startsWith("/checkout/")) {
      console.error("One-rupee API returned an unexpected checkout URL.");
      return NextResponse.json({ error: "Checkout could not be opened safely." }, { status: 502 });
    }

    return NextResponse.json({ checkoutUrl: parsed.toString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("One-rupee checkout creation failed:", error);
    return NextResponse.json({ error: "Unable to create a checkout right now. Please try again later." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
