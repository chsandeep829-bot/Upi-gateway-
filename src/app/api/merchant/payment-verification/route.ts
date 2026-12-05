import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const rawLimit = Number(new URL(request.url).searchParams.get("limit") || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 100;
    const result = await getTurso().execute({
      sql: "SELECT id, source, app_name, sender, title, message, received_at, device_label, created_at FROM macrodroid_forwarded_events WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT ?",
      args: [identity.uid, limit]
    });
    return NextResponse.json({ events: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load forwarded messages." }, { status: unauthorized ? 401 : 500 });
  }
}
