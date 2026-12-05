import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getTurso } from "@/lib/turso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AlertPayload = {
  deviceId?: unknown;
  orderRef?: unknown;
  amountMinor?: unknown;
  utr?: unknown;
  providerPackage?: unknown;
  timestamp?: unknown;
};

function safeEqualHex(a: string, b: string) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Notification alerts are untrusted evidence, never settlement proof.
 * A valid HMAC authenticates the paired companion transport, not the bank alert.
 * All candidate matches are recorded as needs_review and cannot mark PAID.
 */
export async function POST(request: Request) {
  const secret = process.env.ANDROID_RECONCILE_HMAC_SECRET;
  if (!secret || secret.length < 32) {
    return NextResponse.json({ error: "Companion reconciliation is not configured." }, { status: 503 });
  }

  const raw = await request.text();
  if (raw.length > 12_000) return NextResponse.json({ error: "Payload too large." }, { status: 413 });

  const timestampHeader = request.headers.get("x-device-timestamp") || "";
  const signature = request.headers.get("x-device-signature") || "";
  const timestampMs = Number(timestampHeader);
  if (!Number.isSafeInteger(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60_000) {
    return NextResponse.json({ error: "Stale device request." }, { status: 401 });
  }

  const expected = createHmac("sha256", secret).update(timestampHeader + "." + raw, "utf8").digest("hex");
  if (!safeEqualHex(signature, expected)) {
    return NextResponse.json({ error: "Invalid companion signature." }, { status: 401 });
  }

  let body: AlertPayload;
  try { body = JSON.parse(raw) as AlertPayload; }
  catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
  const orderRef = typeof body.orderRef === "string" ? body.orderRef : "";
  const utr = typeof body.utr === "string" ? body.utr.trim().slice(0, 100) : "";
  const providerPackage = typeof body.providerPackage === "string" ? body.providerPackage : "";
  const amountMinor = body.amountMinor;
  const eventMs = typeof body.timestamp === "number" ? body.timestamp : Date.parse(String(body.timestamp || ""));
  const allowedPackages = new Set([
    "com.google.android.apps.nbu.paisa.user",
    "com.phonepe.app",
    "net.one97.paytm",
    "in.org.npci.upiapp",
    "com.bharatpe.app"
  ]);

  if (!/^[A-Za-z0-9_-]{8,80}$/.test(deviceId) ||
      !/^[A-Za-z0-9_-]{4,80}$/.test(orderRef) ||
      !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 1 ||
      !allowedPackages.has(providerPackage) || !Number.isFinite(eventMs) ||
      !utr || utr.length < 6) {
    return NextResponse.json({ error: "Alert fields are invalid." }, { status: 400 });
  }

  try {
    const db = getTurso();
    const deviceResult = await db.execute({
      sql: "SELECT id, merchant_uid FROM notification_devices WHERE id = ? AND active = 1 LIMIT 1",
      args: [deviceId]
    });
    const device = deviceResult.rows[0];
    if (!device) return NextResponse.json({ error: "Device is not paired or is disabled." }, { status: 403 });

    const payloadHash = createHash("sha256").update(raw).digest("hex");
    const orderResult = await db.execute({
      sql: `SELECT p.id, p.order_ref, p.amount_minor, p.created_at, p.expires_at, p.payment_status
            FROM payment_links p
            WHERE p.merchant_uid = ? AND p.order_ref = ? LIMIT 2`,
      args: [String(device.merchant_uid), orderRef]
    });
    const order = orderResult.rows.length === 1 ? orderResult.rows[0] : null;
    let decision: "needs_review" | "no_match" | "expired" | "amount_mismatch" = "no_match";
    if (order) {
      const created = Date.parse(String(order.created_at));
      const expires = Date.parse(String(order.expires_at));
      if (!Number.isFinite(eventMs) || eventMs < created || eventMs > expires || Date.now() > expires) decision = "expired";
      else if (Number(order.amount_minor) !== Number(amountMinor)) decision = "amount_mismatch";
      else if (String(order.payment_status) === "paid") decision = "needs_review";
      else decision = "needs_review";
    }

    const id = randomUUID();
    try {
      await db.execute({
        sql: `INSERT INTO notification_reconciliation_inbox
          (id, merchant_uid, device_id, order_ref, amount_minor, utr, provider_package, notification_at, decision, payload_hash)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, String(device.merchant_uid), deviceId, orderRef, Number(amountMinor), utr,
          providerPackage, new Date(eventMs).toISOString(), decision, payloadHash]
      });
    } catch (error) {
      // A globally unique UTR has already been observed. Record a duplicate event
      // without reusing the UTR; never credit either order from this alert.
      const message = error instanceof Error ? error.message : "";
      if (!/unique|constraint/i.test(message)) throw error;
      return NextResponse.json({ accepted: true, decision: "duplicate_utr", credited: false }, { status: 202 });
    }

    await db.execute({
      sql: "UPDATE notification_devices SET last_seen_at = ? WHERE id = ?",
      args: [new Date().toISOString(), deviceId]
    });

    if (order && decision !== "no_match") {
      await db.execute({
        sql: "UPDATE payment_links SET reconciliation_status = 'needs_review', review_reason = ? WHERE id = ? AND payment_status != 'paid'",
        args: [`Companion alert requires independent provider confirmation: ${decision}`, String(order.id)]
      });
    }
    return NextResponse.json({ accepted: true, decision, credited: false, reviewRequired: decision === "needs_review" }, { status: 202 });
  } catch (error) {
    console.error("Companion alert ingestion failed:", error);
    return NextResponse.json({ error: "Could not process companion alert." }, { status: 500 });
  }
}
