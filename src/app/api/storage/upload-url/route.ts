import { NextResponse } from "next/server";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { createMerchantUploadUrl } from "@/lib/b2";

export const runtime = "nodejs";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const maxBytes = 5 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as { filename?: unknown; contentType?: unknown; size?: unknown };
    const filename = typeof body.filename === "string" ? body.filename : "";
    const contentType = typeof body.contentType === "string" ? body.contentType : "";
    const size = typeof body.size === "number" ? body.size : 0;
    if (!filename || filename.length > 180) return NextResponse.json({ error: "Invalid filename." }, { status: 400 });
    if (!allowedTypes.has(contentType)) return NextResponse.json({ error: "Only JPEG, PNG, WebP and PDF files are accepted." }, { status: 400 });
    if (!Number.isInteger(size) || size <= 0 || size > maxBytes) return NextResponse.json({ error: "File must be between 1 byte and 5 MB." }, { status: 400 });
    const result = await createMerchantUploadUrl(identity.uid, filename, contentType, size);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload URL could not be created.";
    return NextResponse.json({ error: message === "UNAUTHORIZED" ? "Please sign in again." : message }, { status: message === "UNAUTHORIZED" ? 401 : 400 });
  }
}
