import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { handlePaymentWebhook, type WebhookDb } from "@/lib/webhook-intake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function notifyTelegram(chatId: string, orderRef: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const db = getTurso();
  const event = await db.execute({
    sql: "SELECT event_type,amount_minor,transaction_id,review_status FROM webhook_events WHERE order_ref=? ORDER BY created_at DESC LIMIT 1",
    args: [orderRef]
  });
  const row = event.rows[0];
  if (!row) return;
  const message = [
    "<b>Payment update</b>",
    `Order: <code>${orderRef}</code>`,
    `Amount: ₹${(Number(row.amount_minor) / 100).toFixed(2)}`,
    `Event: ${String(row.event_type)}`,
    `Status: <b>${String(row.review_status).toUpperCase()}</b>`,
    "Received by gateway; review required."
  ].join("\n");
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: Number(chatId), text: message, parse_mode: "HTML", disable_web_page_preview: true }),
    cache: "no-store"
  });
  if (!response.ok) console.error("Telegram payment update notification failed.");
}

export async function POST(request: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || "";
  const providerCode = process.env.PAYMENT_PROVIDER_CODE || "";
  if (!secret.trim() || !providerCode.trim()) return NextResponse.json({ error: "Webhook configuration absent" }, { status: 503 });
  try {
    const response = await handlePaymentWebhook(request, {
      secret, providerCode, db: () => getTurso() as unknown as WebhookDb
    });
    const body = await response.json() as { orderRef?: string; accepted?: boolean };
    if (response.status === 202 && body.accepted && body.orderRef) {
      const mapping = await getTurso().execute({
        sql: "SELECT chat_id FROM telegram_payment_chats WHERE order_ref=? LIMIT 1",
        args: [body.orderRef]
      });
      if (mapping.rows[0]) {
        try { await notifyTelegram(String(mapping.rows[0].chat_id), body.orderRef); }
        catch (error) { console.error("Telegram notification failed:", error); }
      }
    }
    return NextResponse.json(body, { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Payment webhook intake failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not record webhook event" }, { status: 500 });
  }
}
