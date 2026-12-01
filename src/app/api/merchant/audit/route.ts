import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
    const result = await getTurso().execute({
      sql: "SELECT id, event_type, metadata_json, created_at FROM audit_events WHERE merchant_uid = ? AND actor_uid = ? ORDER BY created_at DESC LIMIT ?",
      args: [identity.uid, identity.uid, limit]
    });
    return NextResponse.json({ events: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load audit events." }, { status: unauthorized ? 401 : 500 });
  }
}
