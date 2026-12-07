import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { isAdminIdentity } from "@/lib/admin";
import { ensureMerchantRecord } from "@/lib/merchant-bootstrap";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin(request: Request) {
  const identity = await verifyFirebaseBearer(request);
  if (!isAdminIdentity(identity)) throw new Error("FORBIDDEN");
  await ensureMerchantRecord(identity);
  return identity;
}

function displayPayerName(row: Record<string, unknown>): string {
  const saved = typeof row.contributor_name === "string" ? row.contributor_name.trim() : "";
  const isPlaceholder = !saved || /^(?:thank\s+you,?\s*)?contributor!?$/i.test(saved) || /^unknown payer$/i.test(saved);
  if (!isPlaceholder) return saved;

  let note = typeof row.notification_text === "string" ? row.notification_text : "";
  // Older forwarder builds sometimes stored the JSON details object as text.
  if (note.trim().startsWith("{")) {
    try {
      const details = JSON.parse(note) as Record<string, unknown>;
      note = String(details.notification_all_text ?? details.notification_text ?? details.notification_big_text ?? note);
    } catch { /* Keep the original notification text. */ }
  }
  note = note.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
  // Match the payer phrase wherever it appears in the expanded GPay notification.
  const paidYou = note.match(/\b([A-Za-z][A-Za-z .'-]{1,78}?)\s+paid\s+you\b/i)?.[1];
  return paidYou?.trim().replace(/[.,:;]+$/, "") || saved || "Unknown payer";
}

export async function GET(request: Request) {
  try {
    const admin = await requireAdmin(request);
    const db = getTurso();
    const campaigns = await db.execute({
      sql: "SELECT id, public_slug, title, upi_id, payee_name, active, created_at FROM contribution_campaigns WHERE merchant_uid=? AND active=1 ORDER BY created_at DESC",
      args: [admin.uid]
    });
    const contributions = await db.execute({
      sql: "SELECT c.id, c.contributor_name, c.amount_minor, c.transaction_ref, c.created_at, c.notification_text, p.title FROM contributions c JOIN contribution_campaigns p ON p.id=c.campaign_id WHERE p.merchant_uid=? ORDER BY c.created_at ASC",
      args: [admin.uid]
    });
    const base = new URL(request.url);
    return NextResponse.json({
      campaigns: campaigns.rows.map(row => ({ ...row, url: new URL("/contribute/" + String(row.public_slug), base.origin).toString() })),
      contributions: contributions.rows.map(row => ({ ...row, contributor_name: displayPayerName(row as Record<string, unknown>), amount: (Number(row.amount_minor) / 100).toFixed(2) }))
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    const forbidden = error instanceof Error && error.message === "FORBIDDEN";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : forbidden ? "Admin access only." : "Could not load contributions." }, { status: unauthorized ? 401 : forbidden ? 403 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin(request);
    const body = await request.json().catch(() => ({})) as { title?: unknown; upiId?: unknown; payeeName?: unknown };
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const upiId = typeof body.upiId === "string" ? body.upiId.trim() : "";
    const payeeName = typeof body.payeeName === "string" ? body.payeeName.trim().slice(0, 80) : "";
    if (title.length < 2) return NextResponse.json({ error: "Enter a campaign title." }, { status: 400 });
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) return NextResponse.json({ error: "Enter a valid UPI ID." }, { status: 400 });
    if (payeeName.length < 2) return NextResponse.json({ error: "Enter the recipient name shown in your UPI app." }, { status: 400 });
    const slug = randomBytes(12).toString("base64url");
    const id = randomUUID();
    await getTurso().execute({ sql: "UPDATE contribution_campaigns SET active=0 WHERE merchant_uid=?", args: [admin.uid] });
    await getTurso().execute({
      sql: "INSERT INTO contribution_campaigns (id, merchant_uid, public_slug, title, upi_id, payee_name) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, admin.uid, slug, title, upiId, payeeName]
    });
    const url = new URL("/contribute/" + slug, request.url).toString();
    return NextResponse.json({ ok: true, campaign: { id, title, upiId, payeeName, url } }, { status: 201 });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
    const forbidden = error instanceof Error && error.message === "FORBIDDEN";
    return NextResponse.json({ error: unauthorized ? "Please sign in again." : forbidden ? "Admin access only." : "Could not create the contribution QR." }, { status: unauthorized ? 401 : forbidden ? 403 : 500 });
  }
}
