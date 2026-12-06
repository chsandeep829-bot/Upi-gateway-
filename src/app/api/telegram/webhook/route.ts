import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Update = {
  message?: { chat: { id: number }; from?: { first_name?: string }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number } } };
};

async function telegram(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Bot not configured");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store"
  });
  const result = await response.json().catch(() => ({})) as { ok?: boolean; description?: string };
  if (!response.ok || !result.ok) throw new Error(result.description || "Telegram API error");
}

async function say(chatId: number, text: string, replyMarkup?: Record<string, unknown>) {
  await telegram("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) });
}

const baseUrl = () => (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

async function createOrder(chatId: number, customerName: string) {
  const key = process.env.ONE_RUPEE_LIVE_API_KEY;
  const base = baseUrl();
  if (!key || !base) throw new Error("Payment service is not configured.");
  const response = await fetch(`${base}/api/v1/live/orders`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `tg-one-rupee-${randomUUID()}` },
    body: JSON.stringify({ amountMinor: 100, currency: "INR", description: "₹1 Telegram payment", customerName: customerName.slice(0, 80), expiresInMinutes: 30 }),
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({})) as { order?: { id?: string; orderRef?: string; checkoutUrl?: string }; error?: string };
  if (!response.ok || !payload.order?.id || !payload.order.orderRef || !payload.order.checkoutUrl) throw new Error(payload.error || "Could not create order.");
  const checkout = new URL(payload.order.checkoutUrl);
  if (checkout.origin !== base || !checkout.pathname.startsWith("/checkout/")) throw new Error("Invalid checkout URL.");
  const db = getTurso();
  await db.execute({ sql: `CREATE TABLE IF NOT EXISTS telegram_payment_chats (
    order_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, order_ref TEXT NOT NULL, created_at TEXT NOT NULL
  )` });
  await db.execute({
    sql: "INSERT OR REPLACE INTO telegram_payment_chats (order_id,chat_id,order_ref,created_at) VALUES (?,?,?,?)",
    args: [payload.order.id, String(chatId), payload.order.orderRef, new Date().toISOString()]
  });
  return { id: payload.order.id, orderRef: payload.order.orderRef, checkoutUrl: checkout.toString() };
}

async function getStatus(orderId: string) {
  const key = process.env.ONE_RUPEE_LIVE_API_KEY;
  const base = baseUrl();
  if (!key || !base) throw new Error("Payment service is not configured.");
  const response = await fetch(`${base}/api/v1/live/orders?id=${encodeURIComponent(orderId)}`, {
    headers: { Authorization: `Bearer ${key}` }, cache: "no-store"
  });
  const data = await response.json().catch(() => ({})) as { order?: { status?: string }; error?: string };
  if (!response.ok || !data.order) throw new Error(data.error || "Status unavailable.");
  return String(data.order.status || "pending").toLowerCase();
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  if (secret.length < 32 || request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const update = await request.json() as Update;
    if (update.message?.text) {
      const chatId = update.message.chat.id;
      const command = update.message.text.trim().split(/\s+/)[0].split("@")[0].toLowerCase();
      if (command === "/start" || command === "/help") {
        await say(chatId, "<b>₹1 UPI Bot</b>\n/pay — create payment");
      } else if (command === "/pay") {
        try {
          const order = await createOrder(chatId, update.message.from?.first_name || "Telegram user");
          await say(chatId, `<b>Pay ₹1</b>\nOrder: <code>${order.orderRef}</code>`, {
            inline_keyboard: [[{ text: "Pay ₹1", url: order.checkoutUrl }], [{ text: "Check status", callback_data: `status:${order.id}` }]]
          });
        } catch (error) {
          await say(chatId, error instanceof Error ? error.message : "Order failed.");
        }
      } else {
        await say(chatId, "Use /pay");
      }
    }
    if (update.callback_query) {
      const callback = update.callback_query;
      const chatId = callback.message?.chat.id;
      const match = (callback.data || "").match(/^status:([0-9a-f-]{36})$/i);
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Checking…" });
      if (chatId && match) {
        const row = await getTurso().execute({ sql: "SELECT chat_id FROM telegram_payment_chats WHERE order_id=? LIMIT 1", args: [match[1]] });
        if (!row.rows[0] || String(row.rows[0].chat_id) !== String(chatId)) {
          await say(chatId, "Order not found.");
        } else {
          try {
            const status = await getStatus(match[1]);
            await say(chatId, status === "paid"
              ? "Payment update: <b>notification matched</b>. Not bank-verified."
              : `Payment status: <b>${status.toUpperCase()}</b>`);
          } catch {
            await say(chatId, "Status unavailable. Try again.");
          }
        }
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram bot update failed:", error);
    return NextResponse.json({ ok: true });
  }
}
