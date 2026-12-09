import { NextResponse } from "next/server";
import { createHmac, randomUUID } from "node:crypto";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";
import { getTurso } from "@/lib/turso";
import { decryptSecret } from "@/lib/crypto";
import { validatePublicWebhookUrl } from "@/lib/webhook-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const result = await getTurso().execute({
      sql: "SELECT endpoint_url, secret_ciphertext, enabled FROM merchant_webhook_destinations WHERE merchant_uid = ? LIMIT 1",
      args: [identity.uid]
    });
    const row = result.rows[0];
    const endpoint = String(row?.endpoint_url || "");
    const encryptedSecret = String(row?.secret_ciphertext || "");

    if (!row || Number(row.enabled) !== 1 || !endpoint || !encryptedSecret) {
      return NextResponse.json({ error: "Save and enable your webhook URL and signing secret before sending a test." }, { status: 409 });
    }

    let url: URL;
    try { url = new URL(validatePublicWebhookUrl(endpoint)); }
    catch { return NextResponse.json({ error: "The saved webhook URL is no longer allowed. Update it to a public HTTPS hostname." }, { status: 400 }); }

    const secret = decryptSecret(encryptedSecret);
    const payload = {
      id: `evt_test_${randomUUID()}`,
      type: "webhook.test",
      test: true,
      createdAt: new Date().toISOString(),
      data: {
        message: "This is a test webhook from your UPI Gateway. No payment was made and no order status was changed.",
        merchantId: identity.uid
      }
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": `sha256=${signature}`,
          "X-Webhook-Event": "webhook.test",
          "User-Agent": "UPI-Gateway-Webhook-Test/1.0"
        },
        body: rawBody
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      return NextResponse.json({
        ok: false,
        error: response.status >= 300 && response.status < 400
          ? "Your webhook endpoint redirected the request. Configure the final HTTPS URL directly."
          : "Your webhook endpoint did not accept the test event.",
        receiverStatus: response.status
      }, { status: 502 });
    }

    return NextResponse.json({
      ok: true,
      message: "Test webhook delivered successfully.",
      eventId: payload.id,
      receiverStatus: response.status,
      eventType: payload.type
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const unauthorized = message === "UNAUTHORIZED";
    const timedOut = error instanceof Error && error.name === "AbortError";
    return NextResponse.json({
      error: unauthorized ? "Please sign in again."
        : timedOut ? "The webhook endpoint timed out after 8 seconds."
        : "Could not send the test webhook. Check your saved URL and signing secret."
    }, { status: unauthorized ? 401 : timedOut ? 504 : 500 });
  }
}
