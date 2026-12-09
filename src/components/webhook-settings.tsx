"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import WebhookDeliveryHistory from "@/components/webhook-delivery-history";
import { CheckCircle2, Copy, Eye, EyeOff, RefreshCw, Save, Webhook } from "lucide-react";

type Settings = { webhookUrl: string; secretConfigured: boolean; enabled: boolean; updatedAt: string | null };

async function request<T>(method: "GET" | "PUT" | "POST", body?: unknown, path = "/api/merchant/webhook-destination"): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch(path, {
    method, cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Webhook settings request failed.");
  return data as T;
}

export default function WebhookSettings() {
  const [settings, setSettings] = useState<Settings>({ webhookUrl: "", secretConfigured: false, enabled: false, updatedAt: null });
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await request<Settings>("GET");
      setSettings(data); setUrl(data.webhookUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load webhook settings."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function sendTest() {
    setTesting(true); setError(""); setNotice("");
    try {
      const result = await request<{ ok: true; message: string; receiverStatus: number }>(
        "POST", undefined, "/api/merchant/webhook-destination/test"
      );
      setNotice(`Test webhook delivered successfully (receiver HTTP ${result.receiverStatus}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send test webhook.");
    } finally { setTesting(false); }
  }

  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request<{ ok: true; enabled: boolean }>("PUT", { webhookUrl: url, secret, enabled: Boolean(url.trim()) });
      setSecret("");
      setNotice(data.enabled ? "Webhook destination saved and enabled." : "Webhook destination disabled.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save webhook settings."); }
    finally { setBusy(false); }
  }

  return <section className="tools-panel webhook-settings" id="webhook-settings">
    <div className="tools-heading">
      <div><div className="eyebrow">DEVELOPER INTEGRATIONS</div><h2>Webhook settings</h2>
        <p>Save the HTTPS destination and signing secret for your merchant integration.</p>
      </div>
      <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={16}/><span>Refresh</span></button>
    </div>
    <div className="asset-section">
      <div className="asset-heading"><strong><Webhook size={16}/> Your webhook destination</strong>
        <span>{settings.enabled ? "Configured" : "Not configured"}</span>
      </div>
      <label className="field-label">Webhook URL
        <input type="url" inputMode="url" autoComplete="url" placeholder="https://your-domain.com/api/payment-webhook" value={url} onChange={e => setUrl(e.target.value)} maxLength={2048}/>
      </label>
      <label className="field-label">Signing secret
        <span className="password-wrap">
          <input type={showSecret ? "text" : "password"} autoComplete="new-password" placeholder={settings.secretConfigured ? "Saved secret — leave blank to keep it" : "Enter a secret (at least 24 characters)"} value={secret} onChange={e => setSecret(e.target.value)} maxLength={512}/>
          <button type="button" className="password-toggle" aria-label={showSecret ? "Hide secret" : "Show secret"} onClick={() => setShowSecret(v => !v)}>{showSecret ? <EyeOff size={16}/> : <Eye size={16}/>}</button>
        </span>
      </label>
      <p className="tool-help">The secret is encrypted before storage and is never displayed again. Leave it blank to keep the existing secret. Use the same secret on your receiving server to verify signed events.</p>
      <div className="overview-actions">
        <button className="hero-action" type="button" disabled={busy || testing || loading || (Boolean(url.trim()) && !settings.secretConfigured && secret.trim().length < 24) || (Boolean(secret.trim()) && secret.trim().length < 24)} onClick={() => void save()}><Save size={16}/>{busy ? "Saving…" : "Save webhook settings"}</button>
        <button className="overview-text-button" type="button" disabled={busy || testing || loading || !settings.enabled} onClick={() => void sendTest()}><Webhook size={15}/>{testing ? "Sending test…" : "Test webhook"}</button>
        {settings.secretConfigured && <span className="profile-meta"><CheckCircle2 size={14}/> Signing secret saved</span>}
      </div>
      {settings.updatedAt && <p className="tool-help">Last updated {new Date(settings.updatedAt).toLocaleString()}</p>}
    </div>
    <div className="asset-section">
      <div className="asset-heading"><strong>Webhook delivery contract</strong><button type="button" className="overview-text-button" onClick={() => navigator.clipboard.writeText("X-Webhook-Signature: sha256=<hex HMAC-SHA256 of the exact raw request body>")}><Copy size={14}/> Copy signature header</button></div>
      <p className="tool-help">For signed delivery, your receiver should validate an HMAC-SHA256 signature over the exact raw JSON body using your signing secret. The signature header format is X-Webhook-Signature: sha256=&lt;hex&gt;.</p>
      <p className="tool-help">The Test webhook action sends a signed webhook.test event and never changes payment status. Provider events are delivered with reviewStatus: needs_review and paymentConfirmed: false; a delivery receipt means your server accepted the event, not that funds have settled.</p>
    </div>
    <WebhookDeliveryHistory />
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
  </section>;
}
