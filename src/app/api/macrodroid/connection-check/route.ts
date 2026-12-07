import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";

/**
 * Read-only device connection check.
 * Confirms that the server can reach Turso and that the supplied device
 * credential belongs to an active Android forwarder connection.
 * It does not insert events or alter payment state.
 */
export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\\s+([^\\s]+)\\s*$/i)?.[1]?.trim() || "";

  if (!token || token.length < 40 || token.length > 200) {
    return NextResponse.json({ ok: false, connected: false, error: "Invalid device secret format." }, { status: 401 });
  }

  try {
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const db = getTurso();
    const found = await db.execute({
      sql: "SELECT id FROM macrodroid_connections WHERE token_hash = ? AND revoked_at IS NULL LIMIT 1",
      args: [tokenHash]
    });

    if (!found.rows[0]) {
      return NextResponse.json({ ok: false, connected: false, error: "Device secret not found or revoked. Generate a new device token in Connect Merchant." }, { status: 401 });
    }

    await db.execute({ sql: "SELECT 1 AS database_ready", args: [] });

    return NextResponse.json({
      ok: true,
      connected: true,
      database: "connected",
      message: "Device secret verified and database connection is healthy."
    });
  } catch (error) {
    console.error("Android forwarder connection check failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({
      ok: false,
      connected: false,
      error: "The server could not reach its database. Check the server-side TURSO_DATABASE_URL and TURSO_AUTH_TOKEN configuration."
    }, { status: 503 });
  }
}
