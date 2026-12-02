import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { encryptSecret } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";

export const runtime = "nodejs";

class InputError extends Error {}

function fail(error: unknown) {
  if (error instanceof Error && error.message === "UNAUTHORIZED") {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: 400 });
  console.error("Telegram destination request failed:", error);
  return NextResponse.json({ error: "Telegram destination request failed." }, { status: 500 });
}

function validateChatId(value: unknown): string {
  const chatId = typeof value === "string" ? value.trim() : "";
  if (!/^-?\d{5,20}$/.test(chatId)) throw new InputError("Enter a numeric Telegram chat ID. Usernames are not accepted.");
  return chatId;
}

async function verifyTelegramBotToken(token: string) {
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/getMe", {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      cache: "no-store"
    });
    const result = await response.json().catch(() => null) as { ok?: boolean } | null;
    if (!response.ok || !result?.ok) throw new Error("invalid");
  } catch {
    // Keep token-bearing request URLs and provider errors out of application logs.
    throw new InputError("Telegram could not verify this bot token. Check the token and network connection.");
  }
}

function validateBotToken(value: unknown): string {
  const token = typeof value === "string" ? value.trim() : "";
  if (token.length > 200 || !/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    throw new InputError("Enter a valid Telegram bot token from BotFather.");
  }
  return token;
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, chat_id, enabled, created_at, updated_at FROM telegram_destinations WHERE merchant_uid = ? ORDER BY created_at DESC",
      args: [identity.uid]
    });
    return NextResponse.json({ destinations: result.rows });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    await ensureMerchantRecord(identity);
    const body = await request.json() as { chatId?: unknown; botToken?: unknown };
    const chatId = validateChatId(body.chatId);
    const botToken = validateBotToken(body.botToken);

    // Validate without following redirects. Never log or return the token.
    await verifyTelegramBotToken(botToken);

    const id = randomUUID();
    await getTurso().execute({
      sql: "INSERT INTO telegram_destinations (id, merchant_uid, chat_id, bot_token_ciphertext, enabled) VALUES (?, ?, ?, ?, 0)",
      args: [id, identity.uid, chatId, encryptSecret(botToken)]
    });
    await recordAuditEvent(identity.uid, identity.uid, "telegram_destination.created", { destinationId: id });
    return NextResponse.json({
      id,
      chatId,
      enabled: false,
      notice: "Telegram bot verified and saved encrypted. Enable it after sending /start to the bot and confirming the destination chat."
    }, { status: 201 });
  } catch (error) { return fail(error); }
}

export async function PATCH(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { id?: unknown; enabled?: unknown; botToken?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new InputError("Destination ID is required.");

    if (body.botToken !== undefined) {
      const token = validateBotToken(body.botToken);
      await verifyTelegramBotToken(token);
      const updated = await getTurso().execute({
        sql: "UPDATE telegram_destinations SET bot_token_ciphertext = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ?",
        args: [encryptSecret(token), id, identity.uid]
      });
      if (!updated.rowsAffected) return NextResponse.json({ error: "Destination not found." }, { status: 404 });
      await recordAuditEvent(identity.uid, identity.uid, "telegram_destination.token_rotated", { destinationId: id });
      return NextResponse.json({ ok: true, notice: "Bot token updated and encrypted." });
    }

    if (typeof body.enabled !== "boolean") throw new InputError("Provide an enabled state.");
    const updated = await getTurso().execute({
      sql: "UPDATE telegram_destinations SET enabled = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND merchant_uid = ?",
      args: [body.enabled ? 1 : 0, id, identity.uid]
    });
    if (updated.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "telegram_destination.updated", { destinationId: id, enabled: body.enabled });
    return NextResponse.json({ ok: true, changes: Number(updated.rowsAffected) });
  } catch (error) { return fail(error); }
}

export async function DELETE(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json().catch(() => ({})) as { id?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new InputError("Destination ID is required.");
    const removed = await getTurso().execute({
      sql: "DELETE FROM telegram_destinations WHERE id = ? AND merchant_uid = ?",
      args: [id, identity.uid]
    });
    if (removed.rowsAffected) await recordAuditEvent(identity.uid, identity.uid, "telegram_destination.deleted", { destinationId: id });
    return NextResponse.json({ ok: true, changes: Number(removed.rowsAffected) });
  } catch (error) { return fail(error); }
}
