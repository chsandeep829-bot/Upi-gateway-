import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { getRazorpayConfig, razorpayRequest } from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { token?: unknown } | null;
    const token = typeof body?.token === "string" ? body.token : "";
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
      return NextResponse.json({ error: "A valid checkout token is required." }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const db = getTurso();
    const result = await db.execute({
      sql: `SELECT p.id,p.merchant_uid,p.order_ref,p.amount_minor,p.currency,p.status,p.payment_status,p.expires_at
            FROM payment_links p
            WHERE p.token_hash=? LIMIT 1`,
      args: [tokenHash]
    });
    const link = result.rows[0];
    if (!link) return NextResponse.json({ error: "Checkout link not found." }, { status: 404 });
    if (String(link.status) !== "active" || Date.parse(String(link.expires_at)) <= Date.now()) {
      return NextResponse.json({ error: "This checkout link has expired or is inactive." }, { status: 409 });
    }
    if (String(link.payment_status) !== "pending") {
      return NextResponse.json({ error: "This order is not awaiting payment." }, { status: 409 });
    }
    const amount = Number(link.amount_minor);
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 100000000) {
      return NextResponse.json({ error: "The stored order amount is invalid." }, { status: 400 });
    }
    if (String(link.currency).toUpperCase() !== "INR") {
      return NextResponse.json({ error: "Only INR checkout is enabled." }, { status: 400 });
    }

    const { keyId } = getRazorpayConfig();

    // Reuse a still-pending Razorpay order for this link. Crucially, this does not
    // overwrite payment_orders.provider_code/provider_order_id, which belong to
    // the canonical Gateway UPI order until one method actually succeeds.
    const existing = await db.execute({
      sql: `SELECT provider_order_id,amount_minor,currency FROM payment_provider_attempts
            WHERE payment_link_id=? AND merchant_uid=? AND provider_code='razorpay_live' AND status='created'
            ORDER BY created_at DESC LIMIT 1`,
      args: [String(link.id), String(link.merchant_uid)]
    });
    const pending = existing.rows[0];
    if (pending) {
      return NextResponse.json({
        key_id: keyId,
        order_id: String(pending.provider_order_id),
        amount: Number(pending.amount_minor),
        currency: String(pending.currency),
        mode: "live"
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const receipt = String(link.order_ref || link.id).slice(0, 40);
    const order = await razorpayRequest<{ id: string; amount: number; currency: string; receipt: string }>("/orders", {
      method: "POST",
      body: JSON.stringify({
        amount,
        currency: "INR",
        receipt,
        notes: {
          gateway_order_id: String(link.id),
          merchant_uid: String(link.merchant_uid)
        }
      })
    });

    await db.execute({
      sql: `INSERT INTO payment_provider_attempts
            (id,payment_link_id,merchant_uid,provider_code,provider_order_id,amount_minor,currency,status)
            VALUES (?,?,?,'razorpay_live',?,?,?,'created')`,
      args: [randomUUID(), String(link.id), String(link.merchant_uid), order.id, amount, "INR"]
    });

    return NextResponse.json({
      key_id: keyId,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      mode: "live"
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = Number((error as { status?: number })?.status || 0);
    if (error instanceof Error && error.message === "RAZORPAY_LIVE_CREDENTIALS_NOT_CONFIGURED") {
      return NextResponse.json({ error: "Razorpay live credentials are not configured on the server." }, { status: 503 });
    }
    console.error("Razorpay order creation failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: status === 401 ? "Razorpay authentication failed. Check the server-side live credentials." : "Could not create the Razorpay order." },
      { status: status === 401 ? 401 : 500 }
    );
  }
}
