import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TelegramMessage = {
  message_id: number;
  chat: { id: number };
  from?: { first_name?: string; username?: string };
  text?: string;
};
type TelegramUpdate = {
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    data?: string;
    message?: TelegramMessage;
  };
};

const apiBase = () => (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

async function telegram(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram bot is not configured.");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({})) as { ok?: boolean; description?: string };
  if (!response.ok || !data.ok) throw new Error(data.description || `Telegram API error (${response.status}).`);
  return data;
}

async function sendMessage(chatId: number, text: string, replyMarkup?: Record<string, unknown>) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

async function createLiveOrder(customerName: string) {
  const apiKey = process.env.ONE_RUPEE_LIVE_API_KEY;
  const base = apiBase();
  if (!apiKey || !base || !/^UPI_GATEWAY_LIVE_[A-Za-z0-9_-]{30,80}$/.test(apiKey)) {
    throw new Error("Payment service is not configured yet.");
  }
  const response = await fetch(`${base}/api/v1/live/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `tg-one-rupee-${randomUUID()}`
    },
    body: JSON.stringify({
      amountMinor: 100,
      currency: "INR",
      description: "₹1 Telegram bot payment",
      customerName: customerName.slice(0, 100),
      expiresInMinutes: 30
    }),
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({})) as { order?: { id?: string; orderRef?: string; checkoutUrl?: string; expiresAt?: string }; error?: string };
  if (!response.ok || !payload.order?.id || !payload.order.checkoutUrl || !payload.order.orderRef) {
    throw new Error(payload.error || "Could not create your payment order. Please try again.");
  }
  const checkout = new URL(payload.order.checkoutUrl);
  if (checkout.origin !== base || !checkout.pathname.startsWith("/checkout/")) throw new Error("The payment service returned an invalid checkout link.");
  return { id: payload.order.id, orderRef: payload.order.orderRef, checkoutUrl: checkout.toString(), expiresAt: payload.order.expiresAt || "" };
}

async function checkLiveOrder(orderId: string) {
  const apiKey = process.env.ONE_RUPEE_LIVE_API_KEY;
  const base = apiBase();
  if (!apiKey || !base) throw new Error("Payment service is not configured.");
  const response = await fetch(`${base}/api/v1/live/orders?id=${encodeURIComponent(orderId)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({})) as { order?: { status?: string; verification?: string }; error?: string };
  if (!response.ok || !payload.order) throw new Error(payload.error || "Could not check this order.");
  return payload.order;
}

export async function POST(request: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  const received = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (!expected || expected.length < 32 || received !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const update = await request.json() as TelegramUpdate;

    if (update.message?.text) {
      const message = update.message;
      const chatId = message.chat.id;
      const command = message.text.trim().split(/\s+/)[0].split("@")[0].toLowerCase();

      if (command === "/start" || command === "/help") {
        await sendMessage(chatId,
          "👋 <b>Welcome to the ₹1 UPI Payment Bot</b>\n\nUse /pay to create a fresh ₹1 checkout link. You can complete payment in your UPI app.\n\nUse /help to see these instructions."
        );
      } else if (command === "/pay") {
        await sendMessage(chatId, "Creating your ₹1 order securely…");
        try {
          const order = await createLiveOrder(message.from?.first_name || "Telegram customer");
          await sendMessage(chatId,
            `<b>Your ₹1 payment order is ready</b>\n\nOrder: <code>${order.orderRef}</code>\nAmount: <b>₹1.00</b>\n\nOpen the secure checkout below to continue. The order expires in 30 minutes.`,
            { inline_keyboard: [[{ text: "Pay ₹1.00", url: order.checkoutUrl }], [{ text: "Check payment status", callback_data: `status:${order.id}` }]] }
          );
        } catch (error) {
          await sendMessage(chatId, error instanceof Error ? error.message : "Could not create an order. Please try again later.");
        }
      } else {
        await sendMessage(chatId, "Send /pay to create a ₹1 checkout, or /help for instructions.");
      }
    }

    if (update.callback_query) {
      const callback = update.callback_query;
      const chatId = callback.message?.chat.id;
      const match = (callback.data || "").match(/^status:([0-9a-f-]{36})$/i);
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: "Checking order…" });
      if (chatId && match) {
        try {
          const order = await checkLiveOrder(match[1]);
          const status = String(order.status || "pending").toLowerCase();
          const text = status === "paid"
            ? "Payment status: <b>PAID (notification matched)</b>\n\nThis status reflects the gateway's notification reconciliation. It is not independent bank verification."
            : status === "failed" || status === "expired" || status === "cancelled"
              ? `Payment status: <b>${status.toUpperCase()}</b>\n\nCreate a new order with /pay if needed.`
              : "Payment status: <b>PENDING</b>\n\nIf you have completed the UPI payment, allow time for the configured notification reconciliation.";
          await sendMessage(chatId, text);
        } catch (error) {
          await sendMessage(chatId, error instanceof Error ? error.message : "Could not check payment status.");
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook handling failed:", error);
    // Return 200 to prevent Telegram retry storms for malformed or transient updates.
    return NextResponse.json({ ok: true });
  }
}
