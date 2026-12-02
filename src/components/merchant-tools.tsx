"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { KeyRound, Plus, Trash2, Webhook, ShieldCheck, Copy, FileUp, RefreshCw } from "lucide-react";

type ApiKey = { id: string; label: string; key_prefix: string; created_at: string; last_used_at: string | null; expires_at: string | null };
type Provider = { provider_code: string; display_name: string; status: string; configured: number; updated_at: string };
type Webhook = { id: string; url: string; enabled: number; created_at: string };
type Asset = { id: string; filename: string; content_type: string; size_bytes: number; created_at: string };
type Transaction = { id: string; order_id: string; amount_minor: number; currency: string; status: string; provider_code: string; created_at: string };
type AuditEvent = { id: string; event_type: string; metadata_json: string; created_at: string };

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export default function MerchantTools({ activeTab, onTabChange }: { activeTab: "keys" | "providers" | "webhooks"; onTabChange: (tab: "keys" | "providers" | "webhooks") => void }) {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionQuery, setTransactionQuery] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("");
  const [transactionTotal, setTransactionTotal] = useState(0);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [label, setLabel] = useState("Production server");
  const [providerCode, setProviderCode] = useState("my_provider");
  const [providerName, setProviderName] = useState("My payment provider");
  const [credentials, setCredentials] = useState('{"merchant_id":"replace-me","api_key":"replace-me"}');
  const [webhookUrl, setWebhookUrl] = useState("");
  const [oneTimeSecret, setOneTimeSecret] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [tab, setTab] = useState<"keys" | "providers" | "webhooks">(activeTab);
  useEffect(() => { setTab(activeTab); }, [activeTab]);
  function selectTab(next: "keys" | "providers" | "webhooks") { setTab(next); onTabChange(next); }

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [keyData, providerData, webhookData, assetData, transactionData, auditData] = await Promise.all([
        api<{ keys: ApiKey[] }>("/api/merchant/api-keys"),
        api<{ providers: Provider[] }>("/api/merchant/providers"),
        api<{ webhooks: Webhook[] }>("/api/merchant/webhooks"),
        api<{ assets: Asset[] }>("/api/storage/assets"),
        api<{ transactions: Transaction[]; pagination?: { total: number } }>("/api/merchant/transactions?limit=10"),
        api<{ events: AuditEvent[] }>("/api/merchant/audit?limit=10")
      ]);
      setKeys(keyData.keys);
      setProviders(providerData.providers);
      setWebhooks(webhookData.webhooks);
      setAssets(assetData.assets);
      setTransactions(transactionData.transactions);
      setTransactionTotal(transactionData.pagination?.total ?? transactionData.transactions.length);
      setAuditEvents(auditData.events);
      setLastRefreshed(new Date());
      setError("");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { refresh().catch((e) => setError(e instanceof Error ? e.message : "Could not load merchant tools.")); }, [refresh]);

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice(""); setOneTimeSecret("");
    try { await action(); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }

  async function loadMoreTransactions() {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "25", offset: String(transactions.length) });
      if (transactionQuery.trim()) params.set("q", transactionQuery.trim());
      if (transactionStatus) params.set("status", transactionStatus);
      const result = await api<{ transactions: Transaction[]; pagination?: { total: number } }>(`/api/merchant/transactions?${params.toString()}`);
      setTransactions(current => [...current, ...result.transactions]);
      setTransactionTotal(result.pagination?.total ?? transactionTotal);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load more transactions.");
    } finally {
      setBusy(false);
    }
  }

  async function searchTransactions() {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "25", offset: "0" });
      if (transactionQuery.trim()) params.set("q", transactionQuery.trim());
      if (transactionStatus) params.set("status", transactionStatus);
      const result = await api<{ transactions: Transaction[]; pagination?: { total: number } }>(`/api/merchant/transactions?${params.toString()}`);
      setTransactions(result.transactions);
      setTransactionTotal(result.pagination?.total ?? result.transactions.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not search transactions.");
    } finally {
      setBusy(false);
    }
  }

  async function createKey() {
    await perform(async () => {
      const result = await api<{ secret: string; warning: string }>("/api/merchant/api-keys", "POST", { label });
      setOneTimeSecret(result.secret); setNotice(result.warning);
    });
  }

  async function saveProvider() {
    await perform(async () => {
      let parsed: unknown;
      try { parsed = JSON.parse(credentials); } catch { throw new Error("Provider credentials must be valid JSON."); }
      await api("/api/merchant/providers", "PUT", { providerCode, displayName: providerName, credentials: parsed });
      setNotice("Encrypted provider credentials saved. This does not mean the provider account is authorized or connected.");
    });
  }

  async function uploadAsset() {
    if (!selectedFile) return;
    await perform(async () => {
      const file = selectedFile;
      const signed = await api<{ uploadUrl: string; key: string }>("/api/storage/upload-url", "POST", { filename: file.name, contentType: file.type, size: file.size });
      const uploaded = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!uploaded.ok) throw new Error("B2 upload failed. Check the bucket CORS configuration and B2 credentials.");
      await api("/api/storage/assets", "POST", { key: signed.key, filename: file.name, contentType: file.type, size: file.size });
      setSelectedFile(null);
      setNotice("File uploaded to private B2 storage and its ownership verified.");
    });
  }

  async function createWebhook() {
    await perform(async () => {
      const result = await api<{ secret: string; warning: string }>("/api/merchant/webhooks", "POST", { url: webhookUrl });
      setOneTimeSecret(result.secret); setNotice(result.warning); setWebhookUrl("");
    });
  }

  return <section className="tools-panel" id="integration-management">
    <div className="tools-heading"><div><div className="eyebrow">DEVELOPER SETTINGS</div><h2>Integration management</h2><p>Manage credentials and endpoints. Payment execution and webhook delivery are not active yet.</p>{lastRefreshed && <span className="refresh-meta">Updated {lastRefreshed.toLocaleTimeString()}</span>}</div><button className="refresh-button" type="button" onClick={() => refresh().catch(e => setError(e instanceof Error ? e.message : "Could not refresh dashboard data."))} disabled={refreshing || busy} aria-label="Refresh merchant dashboard data"><RefreshCw size={16} className={refreshing ? "spin" : ""}/><span>{refreshing ? "Refreshing" : "Refresh"}</span></button></div>
    <div className="tools-tabs">
      <button className={tab === "keys" ? "active" : ""} onClick={() => selectTab("keys")}><KeyRound size={15}/> API keys</button>
      <button className={tab === "providers" ? "active" : ""} onClick={() => selectTab("providers")}><ShieldCheck size={15}/> Providers</button>
      <button className={tab === "webhooks" ? "active" : ""} onClick={() => selectTab("webhooks")}><Webhook size={15}/> Webhooks</button>
    </div>
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
    {oneTimeSecret && <div className="secret-once"><strong>Copy this secret now</strong><code>{oneTimeSecret}</code><button onClick={() => navigator.clipboard.writeText(oneTimeSecret)}><Copy size={14}/> Copy secret</button></div>}
    {tab === "keys" && <div className="tool-content">
      <div className="inline-create"><input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder="Key label"/><button disabled={busy || label.trim().length < 2} onClick={createKey}><Plus size={15}/> Create key</button></div>
      {keys.length === 0 ? <p className="empty-state">No API keys yet. Create a key for your server integration.</p> : keys.map(key => <div className="tool-row" key={key.id}><div><strong>{key.label}</strong><p><code>{key.key_prefix}••••••••</code> · Created {new Date(key.created_at).toLocaleDateString()}</p></div><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/api-keys", "DELETE", { id: key.id }); })}><Trash2 size={15}/> Revoke</button></div>)}
    </div>}
    {tab === "providers" && <div className="tool-content">
      <p className="tool-help">Store credentials supplied by a payment provider that has approved your merchant account. Keep provider-issued values exactly as provided; adding our prefix would invalidate them. Secrets are encrypted at rest and never returned to the browser.</p>
      <div className="tool-form"><label>Provider code<input value={providerCode} onChange={e => setProviderCode(e.target.value)} placeholder="provider_name"/></label><label>Display name<input value={providerName} onChange={e => setProviderName(e.target.value)} /></label><label>Credentials JSON<textarea value={credentials} onChange={e => setCredentials(e.target.value)} rows={4}/></label><button disabled={busy} onClick={saveProvider}>Save encrypted credentials</button></div>
      {providers.map(provider => <div className="tool-row" key={provider.provider_code}><div><strong>{provider.display_name}</strong><p>{provider.provider_code} · {provider.status} · {provider.configured ? "Credentials saved" : "Not configured"}</p></div><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/providers", "DELETE", { providerCode: provider.provider_code }); })}><Trash2 size={15}/> Remove</button></div>)}
    </div>}
    {tab === "webhooks" && <div className="tool-content">
      <p className="tool-help">Register an HTTPS endpoint. Signing secrets are shown only once. Event delivery is a later implementation phase.</p>
      <div className="inline-create"><input type="url" value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} placeholder="https://your-domain.com/webhooks/upi"/><button disabled={busy || !webhookUrl.trim()} onClick={createWebhook}><Plus size={15}/> Add endpoint</button></div>
      {webhooks.map(hook => <div className="tool-row" key={hook.id}><div><strong>{hook.url}</strong><p>{hook.enabled ? "Enabled" : "Disabled"} · Added {new Date(hook.created_at).toLocaleDateString()}</p></div><div className="row-actions"><button disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/webhooks", "PATCH", { id: hook.id, enabled: !hook.enabled }); })}>{hook.enabled ? "Disable" : "Enable"}</button><button disabled={busy} onClick={() => perform(async () => { const result = await api<{ secret: string; warning: string }>("/api/merchant/webhooks", "PATCH", { id: hook.id, rotateSecret: true }); setOneTimeSecret(result.secret); setNotice(result.warning); })}>Rotate secret</button><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/webhooks", "DELETE", { id: hook.id }); })}><Trash2 size={15}/></button></div></div>)}
    </div>}
    <div className="asset-section" id="private-files">
      <div className="asset-heading"><strong><FileUp size={15}/> Private merchant files</strong><span>{assets.length} recent files</span></div>
      <div className="inline-create"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setSelectedFile(e.target.files?.[0] || null)}/><button disabled={busy || !selectedFile} onClick={uploadAsset}>Upload to B2</button></div>
      {assets.map(asset => <div className="asset-item" key={asset.id}><span>{asset.filename}</span><small>{asset.content_type} · {(asset.size_bytes / 1024).toFixed(1)} KB</small></div>)}
    </div>
    <div className="asset-section" id="transactions">
      <div className="asset-heading"><strong>Transactions</strong><span>{transactionTotal} matching records</span></div>
      <div className="inline-create transaction-filters">
        <input value={transactionQuery} onChange={e => setTransactionQuery(e.target.value)} maxLength={100} placeholder="Search transaction or order ID" aria-label="Search transactions"/>
        <select value={transactionStatus} onChange={e => setTransactionStatus(e.target.value)} aria-label="Filter transaction status">
          <option value="">All statuses</option><option value="created">Created</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="succeeded">Succeeded</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="refunded">Refunded</option><option value="test_created">Test created</option>
        </select>
        <button disabled={busy} onClick={searchTransactions}>Search</button>
      </div>
      {transactions.length === 0 ? <p className="empty-state">No matching transactions. Try another search or status filter.</p> : transactions.map(tx => <div className="asset-item" key={tx.id}><span>{tx.id} · {tx.status}</span><small>{tx.currency} {(tx.amount_minor / 100).toFixed(2)} · {tx.provider_code} · {new Date(tx.created_at).toLocaleString()}</small></div>)}
      {transactionTotal > transactions.length && <><p className="tool-help">Showing {transactions.length} of {transactionTotal} matching records.</p><button className="load-more-button" disabled={busy} onClick={loadMoreTransactions}>{busy ? "Loading…" : "Load more transactions"}</button></>}
    </div>
    <div className="asset-section" id="security-activity">
      <div className="asset-heading"><strong>Security activity</strong><span>{auditEvents.length} recent events</span></div>
      {auditEvents.length === 0 ? <p className="empty-state">No security events recorded yet.</p> : auditEvents.map(event => <div className="asset-item" key={event.id}><span>{event.event_type}</span><small>{new Date(event.created_at).toLocaleString()}</small></div>)}
    </div>
  </section>;
}
