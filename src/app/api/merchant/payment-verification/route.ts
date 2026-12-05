import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const rawLimit = Number(new URL(request.url).searchParams.get("limit") || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 100;
    const db = getTurso();
    const [result, orderResult] = await Promise.all([
      db.execute({
        sql: "SELECT id, source, app_name, sender, title, message, received_at, device_label, created_at FROM macrodroid_forwarded_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT ?",
        args: [identity.uid, limit]
      }),
      db.execute({
        sql: "SELECT order_ref, amount_minor, payment_status FROM payment_links WHERE merchant_uid = ? AND created_at >= datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 1000",
        args: [identity.uid]
      })
    ]);
    const normalize = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const orders = orderResult.rows.map(row => ({
      orderRef: String(row.order_ref || ""),
      normalizedRef: normalize(String(row.order_ref || "")),
      amountMinor: Number(row.amount_minor),
      paymentStatus: String(row.payment_status || "pending")
    })).filter(order => order.normalizedRef);
    const events = result.rows.map(row => {
      const text = [String(row.title || ""), String(row.message || "")].join(" ");
      const orderTokens = text.match(/\bMBG[-_\\s]*[A-Z0-9]{6,}\b/gi) || [];
      const matchedRef = orderTokens.map(normalize).find(token => orders.some(order => order.normalizedRef === token));
      const matchedOrder = matchedRef ? orders.find(order => order.normalizedRef === matchedRef) : undefined;
      const amountMatch = text.match(/[₹]\s*([\d,]+(?:\.\d{1,2})?)/);
      const amountMinor = amountMatch ? Math.round(Number(amountMatch[1].replace(/,/g, "")) * 100) : null;
      const amountMatches = !!matchedOrder && amountMinor !== null && amountMinor === matchedOrder.amountMinor;
      return {
        ...row,
        matchStatus: matchedOrder ? (amountMatches ? (matchedOrder.paymentStatus === "paid" ? "notification_auto_accepted" : "order_and_amount_match") : "order_match_amount_mismatch") : "no_order_match",
        matchedOrderRef: matchedOrder?.orderRef || null,
        matchedOrderStatus: matchedOrder?.paymentStatus || null,
        notificationAmountMinor: amountMinor
      };
    });
    return NextResponse.json({ events });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load forwarded messages." }, { status: unauthorized ? 401 : 500 });
  }
}
