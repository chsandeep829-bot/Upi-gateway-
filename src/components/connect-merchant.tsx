"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { Copy, KeyRound, RefreshCw, ShieldCheck, Smartphone, Trash2, CheckCircle2, AlertTriangle, Bell, MessageSquareText } from "lucide-react";

type Connection = { id: string; token_prefix: string; device_label: string; created_at: string; last_seen_at: string | null; last_notification_at: string | null };

async function api<T>(method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/macrodroid", {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "MacroDroid request failed.");
  return data as T;
}

export default function ConnectMerchant() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [secret, setSecret] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);

  async function refresh() {
    const result = await api<{ connection: Connection | null }>();
    setConnection(result.connection);
  }

  useEffect(() => { void refresh().catch(e => setError(e instanceof Error ? e.message : "Could not load connection status.")); }, []);

  async function createSecret() {
    setBusy(true); setError(""); setNotice(""); setSecret(""); setCopied(false);
    try {
      const result = await api<{ connection: Connection; secret: string; webhookUrl: string; warning: string }>("POST", { deviceLabel: "Google Pay Android phone" });
      setConnection(result.connection);
      setSecret(result.secret);
      setWebhookUrl(result.webhookUrl);
      setNotice(result.warning);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create secret."); }
    finally { setBusy(false); }
  }

  async function revoke() {
    if (!window.confirm("Revoke the MacroDroid secret? Your phone will stop forwarding events until it is reconnected.")) return;
    setBusy(true); setError(""); setNotice(""); setSecret("");
    try { await api("DELETE"); setConnection(null); setNotice("MacroDroid secret revoked."); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not revoke secret."); }
    finally { setBusy(false); }
  }

  async function copyConfiguration() {
    if (!secret || !webhookUrl) return;
    const value = `URL: ${webhookUrl}\nMethod: POST\nHeader: Authorization: Bearer ${secret}\nHeader: Content-Type: application/json\nBody: {"source":"google_pay","app":"{not_app_name}","package":"{not_app_package}","title":"{not_title}","notification":"{notification}","received_at":"{datetime}","device":"{device_name}"}`;
    await navigator.clipboard.writeText(value);
    setCopied(true);
  }

  return <section className="profile-page connect-merchant-page">
    <div className="eyebrow">PAYMENT ALERT CONNECTIONS</div>
    <h1>Connect Merchant</h1>
    <p>Connect Google Pay as your payment-alert source and MacroDroid as the secure Android forwarder.</p>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><Bell size={17}/> Google Pay</strong><span>Notification source</span></div>
      <p className="tool-help">Google Pay runs on your Android phone. MacroDroid listens for Google Pay payment notifications and forwards a minimal event to your UPI Gateway.</p>
      <div className="tool-row"><strong>Google Pay notification listener</strong><span className={connection ? "provider-pending" : "tool-help"}>{connection ? "Forwarder token created" : "Waiting for MacroDroid"}</span></div>
      <p className="tool-help">Open Google Pay → Settings → Notifications and keep payment notifications enabled. MacroDroid must have notification access and a Google Pay notification trigger.</p>
    </div>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><Smartphone size={17}/> MacroDroid</strong><span>{connection ? "Device secret active" : "Not connected"}</span></div>
      <div className="notice credential-safety"><ShieldCheck size={18}/><div><strong>Private device secret</strong><p>Generated securely, stored as a one-way hash, and shown only once. Do not share it or include it in screenshots.</p></div></div>
      {connection ? <>
        <div className="tool-row"><div><strong>{connection.device_label}</strong><p>Secret prefix: <code>{connection.token_prefix}••••••••</code></p><p>Created {new Date(connection.created_at).toLocaleString()}</p></div><span className="provider-pending"><CheckCircle2 size={14}/> Active</span></div>
        <p className="tool-help">Last request: {connection.last_seen_at ? new Date(connection.last_seen_at).toLocaleString() : "No request received yet"}<br/>Last event: {connection.last_notification_at ? new Date(connection.last_notification_at).toLocaleString() : "No alert received yet"}</p>
        <button className="danger-button" type="button" disabled={busy} onClick={revoke}><Trash2 size={15}/> Revoke device secret</button>
      </> : <>
        <p className="tool-help">Generate a token for this phone. Any existing active token will be revoked automatically.</p>
        <button className="submit-button" type="button" disabled={busy} onClick={createSecret}><KeyRound size={16}/> {busy ? "Generating…" : "Connect MacroDroid"}</button>
      </>}
      {secret && <div className="secret-once"><strong><AlertTriangle size={15}/> Copy this secret now — it cannot be displayed again</strong><code>{secret}</code><button type="button" onClick={() => navigator.clipboard.writeText(secret)}><Copy size={14}/> Copy secret</button><div className="tool-help">Webhook URL: <code>{webhookUrl}</code></div><button type="button" onClick={copyConfiguration}><Copy size={14}/> {copied ? "Configuration copied" : "Copy Google Pay forwarding configuration"}</button></div>}
      {error && <p className="tool-error" role="alert">{error}</p>}
      {notice && <p className="tool-notice" role="status">{notice}</p>}
      <button className="refresh-button" type="button" disabled={busy} onClick={() => refresh().catch(e => setError(e instanceof Error ? e.message : "Refresh failed."))}><RefreshCw size={15}/> Refresh connection</button>
    </div>

    <div className="provider-form-card">
      <div className="asset-heading"><strong><MessageSquareText size={17}/> Bank SMS transaction alerts</strong><span>Optional MacroDroid trigger</span></div>
      <p className="tool-help">You can create a separate MacroDroid SMS Received trigger restricted to your bank's transaction-alert sender. Forward only a minimal transaction-alert event. Do not forward OTPs, verification codes, full SMS inboxes, or unrelated personal messages.</p>
      <p className="tool-help">The current webhook stores connection timestamps only; it does not save SMS or notification text, extract payment references, or confirm a payment.</p>
    </div>
  </section>;
}
