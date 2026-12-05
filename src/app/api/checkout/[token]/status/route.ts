import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return NextResponse.json({ error: "Invalid checkout reference." }, { status: 400 });
  }
  try {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const result = await getTurso().execute({
      sql: `SELECT p.id, p.order_ref, p.amount_minor, p.currency, p.payment_status, p.provider_transaction_id,
                   p.paid_at, p.expires_at, p.status
            FROM payment_links p WHERE p.token_hash = ? LIMIT 1`,
      args: [tokenHash]
    });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ error: "Checkout not found." }, { status: 404 });
    const expired = Date.parse(String(row.expires_at)) <= Date.now();
    let status = String(row.payment_status || "pending");
    if (expired && ["pending", "pending_verification"].includes(status)) {
      const now = new Date().toISOString();
      await getTurso().execute({ sql: "UPDATE payment_links SET status='expired',payment_status='expired',updated_at=? WHERE id=? AND status='active' AND payment_status IN ('pending','pending_verification')", args: [now, String(row.id)] });
      await getTurso().execute({ sql: "UPDATE payment_orders SET status='expired',updated_at=? WHERE id=? AND status IN ('created','pending','pending_verification')", args: [now, String(row.id)] });
      status = "expired";
    }
    return NextResponse.json({
      orderRef: String(row.order_ref || ""),
      amountMinor: Number(row.amount_minor),
      currency: String(row.currency),
      status,
      providerTransactionId: row.provider_transaction_id ? String(row.provider_transaction_id) : null,
      paidAt: row.paid_at ? String(row.paid_at) : null,
      linkStatus: expired ? "expired" : String(row.status),
      expiresAt: String(row.expires_at)
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Checkout status lookup failed:", error);
    return NextResponse.json({ error: "Could not retrieve payment status." }, { status: 500 });
  }
}
