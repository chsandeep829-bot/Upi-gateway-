import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { createMivoPayOrder } from "@/lib/mivopay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function appOrigin(request: Request) {
  const configured = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  const origin = configured ? new URL(configured).origin : new URL(request.url).origin;
  const parsed = new URL(origin);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("The application URL must use HTTPS.");
  return parsed.origin;
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return NextResponse.json({ error: "Checkout not found." }, { status: 404 });

  const db = getTurso();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const found = await db.execute({
    sql: `SELECT id, merchant_uid, order_ref, amount_minor, customer_name, description, status, expires_at,
                 gateway_order_id, gateway_pay_url, gateway_qr_url, gateway_check_url, gateway_amount_minor,
                 gateway_expires_at, gateway_create_state
          FROM payment_links WHERE token_hash = ? LIMIT 1`,
    args: [tokenHash]
  });
  const link = found.rows[0];
  if (!link) return NextResponse.json({ error: "Checkout not found." }, { status: 404 });
  if (String(link.status) !== "active" || Date.parse(String(link.expires_at)) <= Date.now()) {
    if (String(link.status) === "active") {
      await db.execute({ sql: "UPDATE payment_links SET status='expired', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='active'", args: [String(link.id)] });
    }
    return NextResponse.json({ error: "This payment link has expired or is unavailable." }, { status: 410 });
  }

  if (link.gateway_order_id && link.gateway_pay_url) {
    return NextResponse.json({
      orderId: String(link.gateway_order_id),
      payUrl: String(link.gateway_pay_url),
      qrUrl: link.gateway_qr_url ? String(link.gateway_qr_url) : null,
      amountMinor: Number(link.gateway_amount_minor ?? link.amount_minor),
      expiresAt: link.gateway_expires_at ? Number(link.gateway_expires_at) : null,
      reused: true
    });
  }

  const claim = await db.execute({
    sql: "UPDATE payment_links SET gateway_create_state='creating', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND gateway_order_id IS NULL AND gateway_create_state='not_started' AND status='active'",
    args: [String(link.id)]
  });
  if (!claim.rowsAffected) {
    const latest = await db.execute({
      sql: "SELECT gateway_create_state, gateway_order_id, gateway_pay_url, gateway_qr_url, gateway_amount_minor, gateway_expires_at FROM payment_links WHERE id=? LIMIT 1",
      args: [String(link.id)]
    });
    const row = latest.rows[0];
    if (row?.gateway_order_id && row.gateway_pay_url) {
      return NextResponse.json({ orderId: String(row.gateway_order_id), payUrl: String(row.gateway_pay_url), qrUrl: row.gateway_qr_url ? String(row.gateway_qr_url) : null, amountMinor: Number(row.gateway_amount_minor), expiresAt: row.gateway_expires_at ? Number(row.gateway_expires_at) : null, reused: true });
    }
    return NextResponse.json({ error: row?.gateway_create_state === "unknown"
      ? "The gateway response could not be confirmed. Contact support before retrying to avoid creating a duplicate payment."
      : "Payment order creation is already in progress. Refresh in a few seconds." }, { status: 409 });
  }

  try {
    const origin = appOrigin(request);
    const created = await createMivoPayOrder({
      amountMinor: Number(link.amount_minor),
      merchantRef: String(link.order_ref),
      callbackUrl: `${origin}/api/webhooks/mivopay`,
      redirectUrl: `${origin}/checkout/${token}`,
      customerName: String(link.customer_name || ""),
      note: String(link.description || "UPI payment")
    });
    const paymentOrderId = randomUUID();
    const tx = await db.transaction("write");
    try {
      await tx.execute({
        sql: `INSERT INTO payment_orders (id, merchant_uid, provider_code, provider_order_id, amount_minor, currency, status, idempotency_key)
              VALUES (?, ?, 'mivopay', ?, ?, 'INR', 'pending', ?)`,
        args: [paymentOrderId, String(link.merchant_uid), created.order_id, created.amount_minor, `mivopay:${String(link.id)}`]
      });
      await tx.execute({
        sql: `UPDATE payment_links SET gateway_order_id=?, gateway_pay_url=?, gateway_qr_url=?, gateway_check_url=?,
                gateway_amount_minor=?, gateway_expires_at=?, gateway_payment_order_id=?, gateway_create_state='created',
                updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
              WHERE id=? AND gateway_create_state='creating'`,
        args: [created.order_id, created.pay_url ?? "", created.qr_url ?? null,
          created.check_url ?? null, created.amount_minor, created.expires_at ?? null,
          paymentOrderId, String(link.id)]
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
    return NextResponse.json({
      orderId: created.order_id,
      payUrl: created.pay_url,
      qrUrl: created.qr_url ?? null,
      amountMinor: created.amount_minor,
      expiresAt: created.expires_at ?? null,
      reused: false
    }, { status: 201 });
  } catch (error) {
    // Do not blindly retry an uncertain network outcome: the provider may have
    // created the order even if our server did not receive its response.
    await db.execute({
      sql: "UPDATE payment_links SET gateway_create_state='unknown', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND gateway_create_state='creating'",
      args: [String(link.id)]
    }).catch(() => undefined);
    console.error("MivoPay order creation failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not confirm payment order creation. Contact support before retrying." }, { status: 502 });
  }
}
