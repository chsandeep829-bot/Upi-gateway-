import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { hashDeviceCredential } from "@/lib/device-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SCREEN_CHARS = 12000;
const MAX_BODY_CHARS = 20000;

function collectText(value: unknown, parts: string[] = [], depth = 0): string[] {
  if (depth > 6 || parts.join("\n").length > MAX_SCREEN_CHARS) return parts;
  if (typeof value === "string") {
    if (value.trim()) parts.push(value.trim());
  } else if (Array.isArray(value)) {
    for (const item of value) collectText(item, parts, depth + 1);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (key.trim()) parts.push(key.trim());
      collectText(item, parts, depth + 1);
    }
  }
  return parts;
}

function parseAmount(text: string): number | null {
  const matches = [...text.matchAll(/(?:₹|INR\s*|Rs\.?\s*)([0-9][0-9,]*(?:\.\d{1,2})?)/gi)];
  if (matches.length !== 1) return null;
  const amount = Number((matches[0][1] || "").replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return null;
  const minor = Math.round(amount * 100);
  return Number.isSafeInteger(minor) ? minor : null;
}

function parseUtr(text: string): string | null {
  const match = text.match(/\b(?:UTR|RRN|UPI\s*(?:REF(?:ERENCE)?|ID)|TRANSACTION\s*(?:ID|REF(?:ERENCE)?))\s*(?:NO\.?|NUMBER|:|#|-)?\s*([0-9]{12})\b/i);
  return match?.[1] ?? null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export async function POST(request: Request) {
  const errorId = randomUUID();
  try {
    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+([A-Za-z0-9_-]{40,100})$/i);
    if (!match) return NextResponse.json({ error: "Missing MacroDroid bearer token." }, { status: 401 });

    const db = getTurso();
    const connectionResult = await db.execute({
      sql: "SELECT id, merchant_uid FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [hashDeviceCredential(match[1])]
    });
    const connection = connectionResult.rows[0];
    if (!connection) return NextResponse.json({ error: "MacroDroid connection is invalid or revoked." }, { status: 401 });

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_CHARS) {
      return NextResponse.json({ error: "Screen observation is too large." }, { status: 413 });
    }

    // MacroDroid dictionary variables can arrive as JSON, arrays, or serialized text.
    // Read once, enforce a size limit, and never persist or log the original payload.
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_CHARS) {
      return NextResponse.json({ error: "Screen observation is too large." }, { status: 413 });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = rawBody;
    }

    const body = asRecord(parsed);
    let screen: unknown = body.screen ?? body.phonepe_screen ?? body.screenText;
    if (screen === undefined) {
      screen = typeof parsed === "string" || Array.isArray(parsed)
        ? parsed
        : Object.fromEntries(
            Object.entries(body).filter(([key]) => !["eventId", "occurredAt", "source"].includes(key))
          );
    }

    // Some MacroDroid configurations insert a dictionary as a JSON string.
    if (typeof screen === "string") {
      try {
        screen = JSON.parse(screen);
      } catch {
        // Keep it as plain text when it is not JSON.
      }
    }

    const text = collectText(screen).join("\n").slice(0, MAX_SCREEN_CHARS);
    if (!text) {
      return NextResponse.json({
        error: "Add a screen dictionary in the 'screen' field, or send the dictionary as the JSON root object."
      }, { status: 400 });
    }

    const debitSignal = /\b(sent|paid\s+to|debited|payment\s+sent|you\s+paid)\b/i.test(text);
    const creditSignal = /\b(received|credited|payment\s+received|money\s+received|you\s+received)\b/i.test(text);
    if (debitSignal || !creditSignal) {
      return NextResponse.json({
        accepted: false,
        needsReview: true,
        reason: "No unambiguous incoming-credit wording was found. No transaction was stored."
      }, { status: 422 });
    }

    const transactionRef = parseUtr(text);
    const amountMinor = parseAmount(text);
    if (!transactionRef || !amountMinor) {
      return NextResponse.json({
        accepted: false,
        needsReview: true,
        reason: "A single labelled 12-digit UTR and one rupee amount are required. No screen text was stored."
      }, { status: 422 });
    }

    const eventUid = typeof body.eventId === "string" && /^[A-Za-z0-9-]{6,40}$/.test(body.eventId.trim())
      ? body.eventId.trim()
      : "S" + randomUUID().replace(/-/g, "").slice(0, 32);
    const occurredAtInput = typeof body.occurredAt === "string" ? body.occurredAt : "";
    const parsedTime = occurredAtInput ? Date.parse(occurredAtInput) : Date.now();
    const occurredAt = Number.isFinite(parsedTime) && parsedTime <= Date.now() + 300000 &&
      parsedTime >= Date.now() - 90 * 24 * 60 * 60 * 1000
      ? new Date(parsedTime).toISOString()
      : new Date().toISOString();
    const source = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "PhonePe screen observation";

    const recent = await db.execute({
      sql: "SELECT COUNT(*) AS total FROM macrodroid_events WHERE merchant_uid = ? AND received_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute')",
      args: [String(connection.merchant_uid)]
    });
    if (Number(recent.rows[0]?.total ?? 0) >= 60) {
      return NextResponse.json({ error: "Rate limit reached. Try again shortly." }, { status: 429 });
    }

    const id = randomUUID();
    try {
      await db.execute({
        sql: "INSERT INTO macrodroid_events (id, merchant_uid, connection_id, event_uid, transaction_ref, amount_minor, source_label, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [id, String(connection.merchant_uid), String(connection.id), eventUid, transactionRef, amountMinor, source || "PhonePe screen observation", occurredAt]
      });
    } catch (error) {
      if (/UNIQUE constraint failed/i.test(error instanceof Error ? error.message : "")) {
        return NextResponse.json({
          accepted: true,
          duplicate: true,
          matchStatus: "DUPLICATE",
          settlementVerified: false
        });
      }
      throw error;
    }

    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
      args: [String(connection.id)]
    });

    return NextResponse.json({
      accepted: true,
      duplicate: false,
      eventId: id,
      transactionRef,
      amountMinor,
      matchStatus: "UNMATCHED",
      settlementVerified: false,
      screenTextStored: false,
      message: "Incoming-credit observation received. The original screen contents were discarded; this is not bank verification."
    });
  } catch (error) {
    // Log only diagnostic metadata; never log the PhonePe screen, UTR, amount, or token.
    console.error("[macrodroid-screen-observation] Request failed", {
      errorId,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message.slice(0, 300) : "Unknown error"
    });
    return NextResponse.json(
      { error: "Could not process MacroDroid screen observation.", errorId },
      { status: 500 }
    );
  }
}
