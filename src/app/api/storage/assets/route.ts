import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { verifyMerchantObject } from "@/lib/b2";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const maxBytes = 5 * 1024 * 1024;

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT id, filename, content_type, size_bytes, created_at FROM merchant_assets WHERE merchant_uid = ? ORDER BY created_at DESC LIMIT 50",
      args: [identity.uid]
    });
    return NextResponse.json({ assets: result.rows });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : "Could not load assets." }, { status: unauthorized ? 401 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { key?: unknown; filename?: unknown; contentType?: unknown; size?: unknown };
    const key = typeof body.key === "string" ? body.key : "";
    const filename = typeof body.filename === "string" ? body.filename.slice(0, 180) : "";
    const contentType = typeof body.contentType === "string" ? body.contentType : "";
    const size = typeof body.size === "number" ? body.size : 0;
    if (!key.startsWith(`merchants/${identity.uid}/assets/`) || key.length > 500) throw new Error("Invalid merchant asset key.");
    if (!filename || !allowedTypes.has(contentType) || !Number.isInteger(size) || size <= 0 || size > maxBytes) throw new Error("Invalid asset metadata.");
    await verifyMerchantObject(identity.uid, key, size, contentType);
    const id = randomUUID();
    await getTurso().execute({
      sql: "INSERT INTO merchant_assets (id, merchant_uid, object_key, filename, content_type, size_bytes) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, identity.uid, key, filename, contentType, size]
    });
    await recordAuditEvent(identity.uid, identity.uid, "asset.uploaded", { assetId: id, contentType, size });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not register asset.";
    const unauthorized = message === "UNAUTHORIZED";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : message }, { status: unauthorized ? 401 : 400 });
  }
}
