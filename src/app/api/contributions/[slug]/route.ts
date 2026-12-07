import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(slug)) return NextResponse.json({ error: "Contribution page not found." }, { status: 404 });
  try {
    const result = await getTurso().execute({
      sql: "SELECT title, upi_id, payee_name FROM contribution_campaigns WHERE public_slug=? AND active=1 LIMIT 1",
      args: [slug]
    });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ error: "Contribution page not found." }, { status: 404 });
    return NextResponse.json({ campaign: { title: String(row.title), upiId: String(row.upi_id), payeeName: String(row.payee_name) } }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not load contribution page." }, { status: 500 });
  }
}
