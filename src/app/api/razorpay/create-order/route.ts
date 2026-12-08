import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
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
      sql: `SELECT p.id,p.merchant_uid,p.order_ref,p.amount_minor,p.currency,p.customer_name,p.description,
                   p.status,p.payment_status,p.expires_at,m.payment_merchant_name
            FROM payment_links p JOIN merchants m ON m.uid=p.merchant_uid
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

    // Reuse the existing payment_orders record for this checkout link; no new
    // database table or client-supplied amount is needed.
    const update = await db.execute({
      sql: `UPDATE payment_orders SET provider_code='razorpay_test',provider_order_id=?,status='pending',
            updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND merchant_uid=?`,
      args: [order.id, String(link.id), String(link.merchant_uid)]
    });
    if (Number(update.rowsAffected) === 0) {
      await db.execute({
        sql: `INSERT INTO payment_orders (id,merchant_uid,provider_code,provider_order_id,amount_minor,currency,status)
              VALUES (?,?, 'razorpay_test', ?, ?, 'INR', 'pending')`,
        args: [String(link.id), String(link.merchant_uid), order.id, amount]
      });
    }

    return NextResponse.json({
      key_id: keyId,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      mode: "test"
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = Number((error as { status?: number })?.status || 0);
    if (error instanceof Error && error.message === "RAZORPAY_TEST_CREDENTIALS_NOT_CONFIGURED") {
      return NextResponse.json({ error: "Razorpay test credentials are not configured on the server." }, { status: 503 });
    }
    console.error("Razorpay order creation failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: status === 401 ? "Razorpay authentication failed. Check the server-side test credentials." : "Could not create the Razorpay order." },
      { status: status === 401 ? 401 : 500 }
    );
  }
}
