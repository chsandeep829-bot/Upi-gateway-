"use client";

import { useCallback, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import PaymentLinks from "@/components/payment-links";
import ApiDocumentation from "@/components/api-documentation";
import { KeyRound, Plus, Trash2, Webhook, Copy, FileUp, RefreshCw, Link2, BookOpen } from "lucide-react";

type ApiKey = { id: string; label: string; key_prefix: string; created_at: string; last_used_at: string | null; expires_at: string | null };
type Webhook = { id: string; url: string; enabled: number; created_at: string };
type TelegramDestination = { id: string; chat_id: string; enabled: number; created_at: string };
type Asset = { id: string; filename: string; content_type: string; size_bytes: number; created_at: string };
type Transaction = { id: string; order_id: string; amount_minor: number; currency: string; status: string; provider_code: string; created_at: string };
type AuditEvent = { id: string; event_type: string; metadata_json: string; created_at: string };
type NotificationEvent = { eventId: string; deviceId: string; category: string; packageName: string; postedAt: number; amountMinor: number | null; receivedAt: string; isTest?: boolean; matchStatus?: string };
type MacroEvent = { id: string; eventId: string; transactionRef: string; amountMinor: number; source: string; payerName: string; bankName: string; accountLast4: string; occurredAt: string; receivedAt: string; matchStatus: string };

async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export default function MerchantTools({ section, activeTab, onTabChange }: { section: "api" | "operations"; activeTab: "keys" | "webhooks" | "links" | "docs"; onTabChange: (tab: "keys" | "webhooks" | "links" | "docs") => void }) {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [telegramDestinations, setTelegramDestinations] = useState<TelegramDestination[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transactionQuery, setTransactionQuery] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("");
  const [transactionTotal, setTransactionTotal] = useState(0);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [notificationEvents, setNotificationEvents] = useState<NotificationEvent[]>([]);
  const [macroEvents, setMacroEvents] = useState<MacroEvent[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [label, setLabel] = useState("Test server integration");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [telegramBotToken, setTelegramBotToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [oneTimeSecret, setOneTimeSecret] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [tab, setTab] = useState<"keys" | "webhooks" | "links" | "docs">(activeTab);
  useEffect(() => { setTab(activeTab); }, [activeTab]);
  function selectTab(next: "keys" | "webhooks" | "links" | "docs") { setTab(next); onTabChange(next); }

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [keyData, webhookData, telegramData, assetData, transactionData, auditData, notificationData, macroData] = await Promise.all([
        api<{ keys: ApiKey[] }>("/api/merchant/api-keys"),
        api<{ webhooks: Webhook[] }>("/api/merchant/webhooks"),
        api<{ destinations: TelegramDestination[] }>("/api/merchant/telegram"),
        api<{ assets: Asset[] }>("/api/storage/assets"),
        api<{ transactions: Transaction[]; pagination?: { total: number } }>("/api/merchant/transactions?limit=10"),
        api<{ events: AuditEvent[] }>("/api/merchant/audit?limit=10"),
        api<{ events: NotificationEvent[] }>("/api/notification/events").catch(() => ({ events: [] as NotificationEvent[] })),
        api<{ events: MacroEvent[] }>("/api/macrodroid/events").catch(() => ({ events: [] as MacroEvent[] }))
      ]);
      setKeys(keyData.keys);
      setWebhooks(webhookData.webhooks);
      setTelegramDestinations(telegramData.destinations);
      setAssets(assetData.assets);
      setTransactions(transactionData.transactions);
      setTransactionTotal(transactionData.pagination?.total ?? transactionData.transactions.length);
      setAuditEvents(auditData.events);
      setNotificationEvents(notificationData.events);
      setMacroEvents(macroData.events);
      setLastRefreshed(new Date());
      setError("");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { refresh().catch((e) => setError(e instanceof Error ? e.message : "Could not load merchant tools.")); }, [refresh]);

  // Poll only notification metadata so the rest of the Operations dashboard is not reloaded every five seconds.
  const refreshNotificationEvents = useCallback(async () => {
    try {
      const [result, macroResult] = await Promise.all([
        api<{ events: NotificationEvent[] }>("/api/notification/events"),
        api<{ events: MacroEvent[] }>("/api/macrodroid/events")
      ]);
      setNotificationEvents(result.events);
      setMacroEvents(macroResult.events);
    } catch {
      // Keep the last successful event lists visible during temporary network errors.
    }
  }, []);

  useEffect(() => {
    if (section !== "operations") return;
    void refreshNotificationEvents();
    const intervalId = window.setInterval(() => { void refreshNotificationEvents(); }, 5000);
    return () => window.clearInterval(intervalId);
  }, [section, refreshNotificationEvents]);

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

  async function createTelegramDestination() {
    await perform(async () => {
      await api("/api/merchant/telegram", "POST", { chatId: telegramChatId, botToken: telegramBotToken });
      setTelegramBotToken("");
      setTelegramChatId("");
      setNotice("Telegram bot verified and saved. Enable it when the bot can receive messages in this chat.");
    });
  }

  async function createWebhook() {
    await perform(async () => {
      const result = await api<{ secret: string; warning: string }>("/api/merchant/webhooks", "POST", { url: webhookUrl });
      setOneTimeSecret(result.secret); setNotice(result.warning); setWebhookUrl("");
    });
  }

  return <section className="tools-panel" id="integration-management">
    <div className="tools-heading"><div><div className="eyebrow">{section === "api" ? "DEVELOPER CENTRE" : "PAYMENT OPERATIONS"}</div><h2>{section === "api" ? "API & Docs" : "Operations tools"}</h2><p>{section === "api" ? "Manage test API keys and webhook registrations, then follow the integration documentation." : "Manage payment links, transaction records and private merchant files."}</p>{lastRefreshed && <span className="refresh-meta">Updated {lastRefreshed.toLocaleTimeString()}</span>}</div><button className="refresh-button" type="button" onClick={() => refresh().catch(e => setError(e instanceof Error ? e.message : "Could not refresh dashboard data."))} disabled={refreshing || busy} aria-label="Refresh merchant dashboard data"><RefreshCw size={16} className={refreshing ? "spin" : ""}/><span>{refreshing ? "Refreshing" : "Refresh"}</span></button></div>
    {section === "api" ? <div className="tools-tabs">
      <button className={tab === "keys" ? "active" : ""} onClick={() => selectTab("keys")}><KeyRound size={15}/> API keys</button>
      <button className={tab === "webhooks" ? "active" : ""} onClick={() => selectTab("webhooks")}><Webhook size={15}/> Webhooks</button>
      <button className={tab === "docs" ? "active" : ""} onClick={() => selectTab("docs")}><BookOpen size={15}/> Integration docs</button>
    </div> : <div className="tools-tabs"><button className="active" onClick={() => selectTab("links")}><Link2 size={15}/> Create payment link</button></div>}
    {error && <p className="tool-error" role="alert">{error}</p>}
    {notice && <p className="tool-notice" role="status">{notice}</p>}
    {oneTimeSecret && <div className="secret-once"><strong>Copy this secret now</strong><code>{oneTimeSecret}</code><button onClick={() => navigator.clipboard.writeText(oneTimeSecret)}><Copy size={14}/> Copy secret</button></div>}
    {section === "api" && tab === "keys" && <div className="tool-content">
      <div className="inline-create"><input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder="Key label"/><button disabled={busy || label.trim().length < 2} onClick={createKey}><Plus size={15}/> Create key</button></div>
      {keys.length === 0 ? <p className="empty-state">No API keys yet. Create a key for your server integration.</p> : keys.map(key => <div className="tool-row" key={key.id}><div><strong>{key.label}</strong><p><code>{key.key_prefix}••••••••</code> · Created {new Date(key.created_at).toLocaleDateString()}</p></div><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/api-keys", "DELETE", { id: key.id }); })}><Trash2 size={15}/> Revoke</button></div>)}
    </div>}
    {section === "operations" && <PaymentLinks />}
    {section === "api" && tab === "webhooks" && <div className="tool-content">
      <p className="tool-help">Receive signed notification.received events from selected Android apps. Only app package, source category, device ID and timestamp are sent; notification text is not collected. These events are not payment confirmations.</p>
      <div className="inline-create"><input type="url" value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} placeholder="https://your-domain.com/webhooks/upi"/><button disabled={busy || !webhookUrl.trim()} onClick={createWebhook}><Plus size={15}/> Add endpoint</button></div>
      {webhooks.map(hook => <div className="tool-row" key={hook.id}><div><strong>{hook.url}</strong><p>{hook.enabled ? "Enabled · notification events" : "Disabled"} · Added {new Date(hook.created_at).toLocaleDateString()}</p></div><div className="row-actions"><button disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/webhooks", "PATCH", { id: hook.id, enabled: !hook.enabled }); })}>{hook.enabled ? "Disable" : "Enable"}</button><button disabled={busy} onClick={() => perform(async () => { const result = await api<{ secret: string; warning: string }>("/api/merchant/webhooks", "PATCH", { id: hook.id, rotateSecret: true }); setOneTimeSecret(result.secret); setNotice(result.warning); })}>Rotate secret</button><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/webhooks", "DELETE", { id: hook.id }); })}><Trash2 size={15}/></button></div></div>)}
      <div className="asset-section">
        <div className="asset-heading"><strong><Webhook size={15}/> Telegram alert destinations</strong><span>{telegramDestinations.length} configured</span></div>
        <p className="tool-help">Telegram receives only a generic app-notification alert: selected app package, category, timestamp and generated event ID. It never receives SMS text, notification contents, OTPs, account details or payment amounts. Alerts are not payment confirmations.</p>
        <div className="inline-create">
          <input value={telegramBotToken} onChange={e => setTelegramBotToken(e.target.value)} type="password" autoComplete="off" placeholder="Telegram bot token" aria-label="Telegram bot token"/>
          <input value={telegramChatId} onChange={e => setTelegramChatId(e.target.value)} inputMode="numeric" placeholder="Numeric chat ID" aria-label="Telegram numeric chat ID"/>
          <button disabled={busy || !telegramBotToken.trim() || !/^-?\d{5,20}$/.test(telegramChatId.trim())} onClick={createTelegramDestination}><Plus size={15}/> Add Telegram</button>
        </div>
        {telegramDestinations.length === 0 ? <p className="empty-state">No Telegram destinations configured.</p> : telegramDestinations.map(destination => <div className="tool-row" key={destination.id}><div><strong>Telegram chat {destination.chat_id}</strong><p>{destination.enabled ? "Enabled · metadata-only alerts" : "Disabled"} · Added {new Date(destination.created_at).toLocaleDateString()}</p></div><div className="row-actions"><button disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/telegram", "PATCH", { id: destination.id, enabled: !destination.enabled }); })}>{destination.enabled ? "Disable" : "Enable"}</button><button className="danger-button" disabled={busy} onClick={() => perform(async () => { await api("/api/merchant/telegram", "DELETE", { id: destination.id }); })}><Trash2 size={15}/></button></div></div>)}
      </div>
    </div>}
    {section === "api" && tab === "docs" && <ApiDocumentation />}
    {section === "operations" && <div className="asset-section" id="macrodroid-events">
      <div className="asset-heading"><strong>MacroDroid transaction observations</strong><span>{macroEvents.length} recent · Auto-refresh every 5 seconds</span></div>
      <p className="tool-help">Structured SMS/notification fields received from your MacroDroid webhook. These are provisional observations, not independent bank settlement proof. Confirm the credit with your bank/provider before marking an order paid.</p>
      {macroEvents.length === 0 ? <p className="empty-state">No MacroDroid transactions received yet. Configure the MacroDroid HTTP Request action in Connect App.</p> : macroEvents.map(event => <div className="asset-item" key={event.id}>
        <span>₹{(event.amountMinor / 100).toFixed(2)} · UTR {event.transactionRef} · {event.matchStatus}</span>
        <small>{event.payerName || "Payer not supplied"} · {event.bankName || event.source} · {event.accountLast4 ? "Account ••••" + event.accountLast4 + " · " : ""}{new Date(event.occurredAt).toLocaleString()}</small>
      </div>)}
      <div className="asset-heading" style={{ marginTop: 20 }}><strong>Legacy Android notification metadata</strong><span>{notificationEvents.length} recent</span></div>
      <p className="tool-help">Existing Android companion events contain app/package metadata only; they do not include payment references or amounts.</p>
      {notificationEvents.length === 0 ? <p className="empty-state">No legacy Android metadata events.</p> : notificationEvents.map(event => <div className="asset-item" key={event.eventId}><span>{event.isTest ? "TEST NOTIFICATION · NOT A PAYMENT" : event.category.toUpperCase() + " · " + event.packageName}</span><small>{new Date(event.receivedAt || event.postedAt).toLocaleString()} · Device {event.deviceId.slice(0, 8)} · {event.isTest ? "End-to-end delivery test" : "Metadata only"}</small></div>)}
    </div>}
    {section === "operations" && <><div className="asset-section" id="private-files">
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
    </div></>}
  </section>;
}
