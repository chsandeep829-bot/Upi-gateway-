"use client";

import { useEffect, useMemo, useState } from "react";
import { auth } from "@/lib/firebase";
import { CircleAlert, PlugZap, ShieldCheck, Trash2 } from "lucide-react";

type Provider = { provider_code: string; display_name: string; status: string; updated_at: string; configured: number };
type Field = { key: string; label: string; secret?: boolean; placeholder?: string };
type CatalogItem = { code: string; name: string; category: string; description: string; fields: Field[]; note: string };

const catalog: CatalogItem[] = [
  { code: "paytm", name: "Paytm Payment Gateway", category: "Payment gateway", description: "Merchant PG integration. Use credentials issued in the official Paytm merchant dashboard.", fields: [{key:"mid",label:"Merchant ID (MID)"},{key:"merchantKey",label:"Merchant Key",secret:true},{key:"websiteName",label:"Website name"},{key:"industryTypeId",label:"Industry type ID"},{key:"channelId",label:"Channel ID"}], note:"Requires an approved Paytm merchant account and API access." },
  { code: "phonepe", name: "PhonePe Payment Gateway", category: "Payment gateway", description: "PhonePe PG credentials for your approved merchant integration.", fields: [{key:"merchantId",label:"Merchant ID"},{key:"clientId",label:"Client ID"},{key:"clientSecret",label:"Client Secret",secret:true},{key:"clientVersion",label:"Client version"}], note:"Use the credential set and API version shown in your PhonePe merchant onboarding." },
  { code: "bharatpe", name: "BharatPe", category: "Merchant provider", description: "Connect merchant API credentials only if BharatPe has enabled API access for your business.", fields: [{key:"merchantId",label:"Merchant ID"},{key:"clientId",label:"Client ID (if issued)"},{key:"apiKey",label:"API key (if issued)",secret:true},{key:"apiSecret",label:"API secret (if issued)",secret:true}], note:"BharatPe merchant API availability and field names depend on your approved integration. Never enter your UPI PIN or consumer-app password." },
  { code: "razorpay", name: "Razorpay", category: "Payment gateway", description: "Standard Razorpay merchant API credentials.", fields: [{key:"keyId",label:"Key ID"},{key:"keySecret",label:"Key Secret",secret:true}], note:"Create API keys in the official Razorpay dashboard. Payment callback verification will require a separately implemented, signed provider adapter." },
  { code: "cashfree", name: "Cashfree Payments", category: "Payment gateway", description: "Cashfree merchant API credentials.", fields: [{key:"clientId",label:"Client ID"},{key:"clientSecret",label:"Client Secret",secret:true}], note:"Use the credentials issued for your Cashfree sandbox or production environment." },
  { code: "payu", name: "PayU", category: "Payment gateway", description: "PayU merchant integration credentials.", fields: [{key:"merchantKey",label:"Merchant Key"},{key:"salt",label:"Salt",secret:true}], note:"Use only the merchant key and salt supplied by PayU for your account." },
  { code: "ccavenue", name: "CCAvenue", category: "Payment gateway", description: "CCAvenue account integration details.", fields: [{key:"merchantId",label:"Merchant ID"},{key:"accessCode",label:"Access Code",secret:true},{key:"workingKey",label:"Working Key",secret:true}], note:"Use the credentials from your CCAvenue merchant control panel." },
  { code: "easebuzz", name: "Easebuzz", category: "Payment gateway", description: "Easebuzz merchant API credentials.", fields: [{key:"key",label:"Merchant key"},{key:"salt",label:"Salt",secret:true}], note:"Use the credentials from your approved Easebuzz account." },
  { code: "instamojo", name: "Instamojo", category: "Payment gateway", description: "Instamojo API credentials.", fields: [{key:"clientId",label:"Client ID"},{key:"clientSecret",label:"Client Secret",secret:true}], note:"Use API credentials from the official Instamojo developer dashboard." },
  { code: "custom", name: "Other provider", category: "Custom", description: "Save credentials for another provider after confirming its official integration requirements.", fields: [{key:"providerName",label:"Provider name"},{key:"merchantId",label:"Merchant ID"},{key:"apiKey",label:"API key",secret:true},{key:"apiSecret",label:"API secret",secret:true}], note:"Saving credentials does not create a working adapter. The provider must be integrated and verified separately." }
];

async function api<T>(method: string, body?: unknown): Promise<T> {
  const user = auth?.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await fetch("/api/merchant/providers", { method, headers: { Authorization: `Bearer ${token}`, ...(body ? {"Content-Type":"application/json"} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Provider request failed.");
  return data as T;
}

export default function ConnectMerchant() {
  const [providers,setProviders]=useState<Provider[]>([]);
  const [selected,setSelected]=useState("paytm");
  const [values,setValues]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const active=useMemo(()=>catalog.find(item=>item.code===selected) || catalog[0],[selected]);
  async function refresh(){const data=await api<{providers:Provider[]}>("GET");setProviders(data.providers || []);}
  useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:"Could not load providers."));},[]);
  async function save(){
    setBusy(true);setError("");setNotice("");
    try{
      const credentials=Object.fromEntries(active.fields.map(field=>[field.key,(values[field.key]||"").trim()] as const).filter(([,value])=>Boolean(value)));
      const missing=active.fields.filter(field=>!field.key.includes("optional") && !field.key.endsWith("Optional") && !credentials[field.key] && !/if issued/i.test(field.label));
      if(missing.length) throw new Error("Please complete: "+missing.map(field=>field.label).join(", "));
      const displayName=selected==="custom" ? (credentials.providerName || "Other provider") : active.name;
      await api("PUT",{providerCode:selected,displayName,credentials});
      setNotice("Details saved securely. Status is Pending until the official provider integration is authorized and tested.");
      setValues({});
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Could not save provider details.");}
    finally{setBusy(false);}
  }
  async function remove(code:string){
    if(!window.confirm("Remove the saved provider credentials?")) return;
    setBusy(true);setError("");setNotice("");
    try{await api("DELETE",{providerCode:code});await refresh();setNotice("Provider credentials removed.");}
    catch(e){setError(e instanceof Error?e.message:"Could not remove provider.");}
    finally{setBusy(false);}
  }
  return <section className="profile-page connect-merchant-page">
    <div className="eyebrow">MERCHANT INTEGRATIONS</div>
    <h1>Connect Merchant</h1>
    <p>Choose a payment provider, enter the merchant credentials it issued to your business, and save them securely.</p>
    <div className="notice credential-safety"><ShieldCheck size={18}/><div><strong>Only official merchant credentials</strong><p>Never enter your UPI PIN, OTP, personal banking password, card PIN or consumer-app login. Credentials are encrypted before being stored. Saving details alone does not activate payment processing.</p></div></div>
    <div className="provider-grid">
      {catalog.map(item=><button type="button" key={item.code} className={selected===item.code?"provider-card selected":"provider-card"} onClick={()=>{setSelected(item.code);setValues({});setError("");setNotice("");}}><span>{item.name}</span><small>{item.category}</small></button>)}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong><PlugZap size={17}/> {active.name}</strong><span>{active.category}</span></div>
      <p className="tool-help">{active.description}</p>
      {active.fields.map(field=><label className="field-label" key={field.key}>{field.label}<input type={field.secret?"password":"text"} autoComplete="off" value={values[field.key]||""} onChange={e=>setValues(current=>({...current,[field.key]:e.target.value}))} placeholder={field.placeholder||`Enter ${field.label}`}/></label>)}
      <p className="tool-help">{active.note}</p>
      <button className="submit-button" type="button" disabled={busy} onClick={save}>{busy?"Saving securely…":"Save merchant details"}</button>
      {error&&<p className="tool-error" role="alert">{error}</p>}
      {notice&&<p className="tool-notice" role="status">{notice}</p>}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong>Saved merchant connections</strong><span>{providers.length} saved</span></div>
      {providers.length===0?<p className="empty-state">No merchant providers connected yet.</p>:providers.map(provider=><div className="tool-row" key={provider.provider_code}><div><strong>{provider.display_name}</strong><p>{provider.status.toUpperCase()} · {provider.configured?"Credentials saved":"No credentials"} · Updated {new Date(provider.updated_at).toLocaleDateString()}</p></div><span className="provider-pending"><CircleAlert size={14}/> {provider.status==="connected"?"Connected": "Pending verification"}</span><button className="danger-button" type="button" disabled={busy} onClick={()=>remove(provider.provider_code)}><Trash2 size={15}/> Remove</button></div>)}
    </div>
    <div className="provider-form-card">
      <div className="asset-heading"><strong>UPI apps customers can use</strong><span>QR / UPI intent</span></div>
      <div className="tool-help">These customer apps can scan a merchant UPI QR or open a UPI intent. They are not interchangeable merchant gateway APIs. Add your merchant UPI ID under UPI details to enable direct UPI checkout.<div className="upi-app-grid"><span>Google Pay</span><span>PhonePe UPI</span><span>Paytm UPI</span><span>BharatPe QR</span><span>BHIM</span><span>Other UPI apps</span></div></div>
    </div>
  </section>;
}
