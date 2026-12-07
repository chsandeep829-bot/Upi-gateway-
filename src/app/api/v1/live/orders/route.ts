import { NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { authenticateLiveApiKey } from "@/lib/api-auth";
import { enforceLiveApiRateLimit } from "@/lib/rate-limit";
import { encryptSecret, decryptSecret, signCheckoutToken } from "@/lib/crypto";
import { recordAuditEvent } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function origin(request: Request) {
  const configured = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  const url = new URL(configured || request.url);
  if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("APP_BASE_URL must use HTTPS.");
  return url.origin;
}

function failure(error: unknown) {
  const unauthorized = error instanceof Error && error.message === "UNAUTHORIZED";
  if (!unauthorized) console.error("Live API order request failed:", error);
  return NextResponse.json({ error: unauthorized ? "A valid, active live API key is required." : "The live order request could not be completed." }, { status: unauthorized ? 401 : 500 });
}

export async function POST(request: Request) {
  try {
    const identity = await authenticateLiveApiKey(request);
    const rate = await enforceLiveApiRateLimit(identity.apiKeyId);
    if (!rate.allowed) return NextResponse.json({ error: "Live API rate limit exceeded.", retryAfterSeconds: rate.retryAfter }, { status: 429, headers: { "Retry-After": String(rate.retryAfter) } });

    const idempotencyKey = request.headers.get("idempotency-key") || "";
    if (!/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) return NextResponse.json({ error: "Provide an Idempotency-Key header (8–100 safe characters)." }, { status: 400 });

    const body = await request.json().catch(() => ({})) as { amountMinor?: unknown; currency?: unknown; description?: unknown; customerName?: unknown; expiresInMinutes?: unknown };
    const amountMinor = body.amountMinor;
    const currency = typeof body.currency === "string" ? body.currency.toUpperCase() : "INR";
    const description = typeof body.description === "string" ? body.description.trim().slice(0,120) : "";
    const customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0,100) : "";
    const expiresInMinutes = body.expiresInMinutes === undefined ? 1440 : body.expiresInMinutes;
    if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor < 100 || amountMinor > 100000000) return NextResponse.json({ error: "amountMinor must be an integer from 100 to 100000000 paise." }, { status: 400 });
    if (currency !== "INR") return NextResponse.json({ error: "Only INR is supported." }, { status: 400 });
    if (typeof expiresInMinutes !== "number" || !Number.isInteger(expiresInMinutes) || expiresInMinutes < 5 || expiresInMinutes > 43200) return NextResponse.json({ error: "expiresInMinutes must be between 5 and 43200." }, { status: 400 });

    const db = getTurso();
    const existing = await db.execute({
      sql: `SELECT o.id,o.amount_minor,o.currency,o.status,o.created_at,o.provider_account_id,o.webhook_provider_code,p.token_ciphertext,p.order_ref,p.payment_status,p.expires_at
            FROM payment_orders o JOIN payment_links p ON p.id=o.id
            WHERE o.merchant_uid=? AND o.provider_code='upi_intent' AND o.idempotency_key=? LIMIT 1`,
      args: [identity.merchantUid,idempotencyKey]
    });
    if (existing.rows[0]) {
      const row = existing.rows[0];
      if (Number(row.amount_minor) !== amountMinor || String(row.currency) !== currency) return NextResponse.json({ error: "This idempotency key was already used with different order details." }, { status: 409 });
      const token = decryptSecret(String(row.token_ciphertext));
      return NextResponse.json({ order: { id: String(row.id), orderRef: String(row.order_ref), amountMinor, currency, status: String(row.payment_status || "pending"), checkoutUrl: `${origin(request)}/checkout/${token}?sig=${signCheckoutToken(token)}`, expiresAt: String(row.expires_at), mode: "live_upi_intent", paymentInitiated: false, verification: "notification_reconciliation_only", merchantAccountId: String(row.provider_account_id || identity.merchantUid) }, idempotentReplay: true }, { status: 200 });
    }

    const merchant = await db.execute({ sql: "SELECT payment_merchant_name,upi_id,public_merchant_id FROM merchants WHERE uid=? LIMIT 1", args: [identity.merchantUid] });
    const profile = merchant.rows[0];
    const upiId = String(profile?.upi_id || "").trim();
    const merchantName = String(profile?.payment_merchant_name || "").trim();
    const merchantAccountId = String(profile?.public_merchant_id || identity.merchantUid).trim();
    const webhookProviderCode = (process.env.PAYMENT_PROVIDER_CODE || "").trim();
    if (!profile || merchantName.length < 2 || !/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) return NextResponse.json({ error: "Complete your merchant display name and valid UPI ID in the dashboard before creating live orders." }, { status: 409 });

    const expiresAt = new Date(Date.now() + expiresInMinutes * 60000).toISOString();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const id = randomUUID();
    const orderRef = `MBG-${randomBytes(5).toString("hex").toUpperCase()}`;
    const tx = await db.transaction("write");
    try {
      await tx.execute({ sql: `INSERT INTO payment_links
        (id,merchant_uid,token_hash,token_ciphertext,order_ref,amount_minor,currency,customer_name,description,status,expires_at)
        VALUES (?,?,?,?,?,?, 'INR', ?, ?, 'active', ?)`,
        args: [id,identity.merchantUid,tokenHash,encryptSecret(token),orderRef,amountMinor,customerName,description,expiresAt] });
      await tx.execute({ sql: `INSERT INTO payment_orders
        (id,merchant_uid,provider_code,provider_order_id,amount_minor,currency,status,idempotency_key,expires_at,provider_account_id,webhook_provider_code)
        VALUES (?,?,'upi_intent',?,?, 'INR','pending',?,?,?,?)`,
        args: [id,identity.merchantUid,orderRef,amountMinor,idempotencyKey,expiresAt,merchantAccountId,webhookProviderCode || null] });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(()=>undefined);
      throw error;
    }
    await recordAuditEvent(identity.merchantUid,identity.merchantUid,"live_api_order.created",{orderId:id,orderRef,amountMinor,currency});
    return NextResponse.json({ order: { id,orderRef,amountMinor,currency,status:"pending",checkoutUrl:`${origin(request)}/checkout/${token}?sig=${signCheckoutToken(token)}`,expiresAt,mode:"live_upi_intent",paymentInitiated:false,verification:"notification_reconciliation_only",merchantAccountId }, idempotentReplay:false }, { status:201, headers: { "Cache-Control":"no-store", "X-RateLimit-Limit":String(rate.limit), "X-RateLimit-Remaining":String(rate.remaining) } });
  } catch (error) { return failure(error); }
}

export async function GET(request: Request) {
  try {
    const identity = await authenticateLiveApiKey(request);
    const rate = await enforceLiveApiRateLimit(identity.apiKeyId);
    if (!rate.allowed) return NextResponse.json({ error:"Live API rate limit exceeded.",retryAfterSeconds:rate.retryAfter }, { status:429,headers:{"Retry-After":String(rate.retryAfter)} });
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id || id.length > 80) return NextResponse.json({ error:"A valid order id query parameter is required." },{status:400});
    const result = await getTurso().execute({ sql:`SELECT o.id,o.provider_order_id,o.amount_minor,o.currency,o.status,o.created_at,o.updated_at,p.payment_status,p.expires_at,p.paid_at,p.provider_transaction_id
      FROM payment_orders o JOIN payment_links p ON p.id=o.id
      WHERE o.id=? AND o.merchant_uid=? AND o.provider_code='upi_intent' LIMIT 1`,args:[id,identity.merchantUid] });
    const row=result.rows[0];
    if(!row)return NextResponse.json({error:"Live order not found."},{status:404});
    const paymentStatus=String(row.payment_status||"pending");
    return NextResponse.json({order:{id:String(row.id),orderRef:String(row.provider_order_id||""),amountMinor:Number(row.amount_minor),currency:String(row.currency),status:paymentStatus,createdAt:String(row.created_at),updatedAt:String(row.updated_at),expiresAt:String(row.expires_at),providerTransactionId:row.provider_transaction_id?String(row.provider_transaction_id):null,paidAt:row.paid_at?String(row.paid_at):null,verification:paymentStatus==="paid"?"notification_matched_not_bank_verified":"not_independently_verified"}},{headers:{"Cache-Control":"no-store"}});
  } catch(error){return failure(error);}
}
