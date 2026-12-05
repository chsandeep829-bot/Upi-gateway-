import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() || "";
    if (!token || token.length < 40 || token.length > 200) {
      return NextResponse.json({ error: "Unauthorized device." }, { status: 401 });
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const db = getTurso();
    const found = await db.execute({
      sql: "SELECT id FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [tokenHash]
    });
    const connection = found.rows[0];
    if (!connection) return NextResponse.json({ error: "Unauthorized device." }, { status: 401 });

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "A JSON event body is required." }, { status: 400 });
    const isTest = body.test === true || body.source === "test";
    await db.execute({
      sql: "UPDATE macrodroid_connections SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), last_notification_at = CASE WHEN ? = 1 THEN last_notification_at ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END WHERE id = ? AND revoked_at IS NULL",
      args: [isTest ? 1 : 0, String(connection.id)]
    });
    return NextResponse.json({ ok: true, accepted: true, kind: isTest ? "test" : "notification", paymentVerified: false });
  } catch (error) {
    console.error("MacroDroid webhook failed:", error);
    return NextResponse.json({ error: "Could not accept the device event." }, { status: 500 });
  }
}
