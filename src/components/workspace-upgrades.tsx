"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity, Bell, BookOpen, Building2, Check, ChevronRight, CircleHelp,
  Clipboard, Code2, Download, ExternalLink, LifeBuoy, Palette, Save,
  Search, Settings2, ShieldCheck, Sparkles, UserRound
} from "lucide-react";

type Section = "analytics" | "profile" | "notifications" | "developer" | "support" | "preferences";

type ProfileDraft = {
  displayName: string;
  businessName: string;
  contactEmail: string;
  website: string;
  supportNote: string;
};

const profileKey = "upi-gateway.workspace-profile.v1";
const preferencesKey = "upi-gateway.workspace-preferences.v1";

const sections: Array<{ id: Section; label: string; description: string; icon: typeof Activity }> = [
  { id: "analytics", label: "Insights", description: "Understand your workspace", icon: Activity },
  { id: "profile", label: "Profile", description: "Personal workspace details", icon: Building2 },
  { id: "notifications", label: "Notifications", description: "Product updates and reminders", icon: Bell },
  { id: "developer", label: "Developer", description: "Guides and integration resources", icon: Code2 },
  { id: "support", label: "Help & support", description: "Prepare a support request", icon: LifeBuoy },
  { id: "preferences", label: "Preferences", description: "Appearance and workspace comfort", icon: Settings2 }
];

const defaultProfile: ProfileDraft = {
  displayName: "",
  businessName: "",
  contactEmail: "",
  website: "",
  supportNote: ""
};

export default function WorkspaceUpgrades({
  userName,
  userEmail,
  onOpenApiDocs
}: {
  userName: string;
  userEmail: string;
  onOpenApiDocs: () => void;
}) {
  const [section, setSection] = useState<Section>("analytics");
  const [profile, setProfile] = useState<ProfileDraft>(defaultProfile);
  const [saved, setSaved] = useState(false);
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [appearance, setAppearance] = useState<"light" | "system">("light");
  const [noticeRead, setNoticeRead] = useState(false);
  const [supportTopic, setSupportTopic] = useState("General workspace help");
  const [supportMessage, setSupportMessage] = useState("");

  useEffect(() => {
    try {
      const storedProfile = localStorage.getItem(profileKey);
      if (storedProfile) setProfile({ ...defaultProfile, ...JSON.parse(storedProfile) });
      const storedPreferences = localStorage.getItem(preferencesKey);
      if (storedPreferences) {
        const parsed = JSON.parse(storedPreferences);
        if (parsed.density === "compact" || parsed.density === "comfortable") setDensity(parsed.density);
        if (parsed.appearance === "light" || parsed.appearance === "system") setAppearance(parsed.appearance);
      }
    } catch {
      // Ignore malformed browser-local preferences and keep safe defaults.
    }
  }, []);

  const active = useMemo(() => sections.find(item => item.id === section)!, [section]);

  function saveProfile() {
    localStorage.setItem(profileKey, JSON.stringify(profile));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2200);
  }

  function savePreferences(nextDensity = density, nextAppearance = appearance) {
    setDensity(nextDensity);
    setAppearance(nextAppearance);
    localStorage.setItem(preferencesKey, JSON.stringify({ density: nextDensity, appearance: nextAppearance }));
  }

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      window.alert("Copied to clipboard.");
    } catch {
      window.alert("Clipboard access is unavailable in this browser.");
    }
  }

  function downloadSupportDraft() {
    const body = [
      "UPI Gateway support request",
      "Account: " + (userEmail || "Not available"),
      "Topic: " + supportTopic,
      "",
      supportMessage.trim() || "Please contact me about my workspace."
    ].join("\n");
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "upi-gateway-support-request.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className={`workspace-upgrades density-${density}`}>
      <div className="wu-heading">
        <div>
          <div className="wu-eyebrow"><Sparkles size={14} /> WORKSPACE TOOLKIT</div>
          <h1>Workspace tools</h1>
          <p>Useful tools for your business workspace, kept separate from payment processing.</p>
        </div>
        <span className="wu-safe-label"><ShieldCheck size={14} /> Payment systems unchanged</span>
      </div>

      <div className="wu-layout">
        <aside className="wu-sidebar" aria-label="Workspace tools">
          {sections.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.id} type="button" className={section === item.id ? "wu-nav active" : "wu-nav"} onClick={() => setSection(item.id)}>
                <Icon size={17} />
                <span><strong>{item.label}</strong><small>{item.description}</small></span>
                <ChevronRight size={15} />
              </button>
            );
          })}
        </aside>

        <div className="wu-content">
          <div className="wu-panel-heading">
            <div><span>{active.label.toUpperCase()}</span><h2>{active.label}</h2></div>
            <span className="wu-local-tag">Workspace tools</span>
          </div>

          {section === "analytics" && (
            <div className="wu-stack">
              <div className="wu-intro-card">
                <div className="wu-icon-box"><Activity size={20} /></div>
                <div><h3>Operational insights</h3><p>A clean overview of the tools available in your workspace. This area does not read or change payment records.</p></div>
              </div>
              <div className="wu-grid">
                <article className="wu-info-card"><span className="wu-card-icon"><Building2 size={18}/></span><strong>Business workspace</strong><p>Keep your public-facing profile notes and contact details organized.</p><button onClick={() => setSection("profile")}>Open profile <ChevronRight size={14}/></button></article>
                <article className="wu-info-card"><span className="wu-card-icon"><Bell size={18}/></span><strong>Product updates</strong><p>Review workspace announcements and general reminders.</p><button onClick={() => setSection("notifications")}>View updates <ChevronRight size={14}/></button></article>
                <article className="wu-info-card"><span className="wu-card-icon"><Code2 size={18}/></span><strong>Developer resources</strong><p>Find integration documentation and API guidance.</p><button onClick={() => setSection("developer")}>Open resources <ChevronRight size={14}/></button></article>
                <article className="wu-info-card"><span className="wu-card-icon"><LifeBuoy size={18}/></span><strong>Support preparation</strong><p>Prepare a clear support request you can save and share.</p><button onClick={() => setSection("support")}>Get help <ChevronRight size={14}/></button></article>
              </div>
              <div className="wu-note"><ShieldCheck size={17}/><p><strong>Data boundary</strong><br/>No payment totals or transaction statistics are fabricated here. Existing payment analytics remain in the current dashboard.</p></div>
            </div>
          )}

          {section === "profile" && (
            <div className="wu-stack">
              <div className="wu-note"><UserRound size={17}/><p><strong>Personal workspace profile</strong><br/>These optional notes are saved only in this browser. They do not update merchant UPI details, checkout identity or payment settings.</p></div>
              <div className="wu-form-grid">
                <label>Display name<input value={profile.displayName} onChange={e => setProfile({ ...profile, displayName: e.target.value })} placeholder={userName || "Your name"}/></label>
                <label>Business name<input value={profile.businessName} onChange={e => setProfile({ ...profile, businessName: e.target.value })} placeholder="Business or project name"/></label>
                <label>Contact email<input type="email" value={profile.contactEmail} onChange={e => setProfile({ ...profile, contactEmail: e.target.value })} placeholder={userEmail || "contact@example.com"}/></label>
                <label>Website<input value={profile.website} onChange={e => setProfile({ ...profile, website: e.target.value })} placeholder="https://example.com"/></label>
                <label className="wu-full">Internal note<textarea rows={3} value={profile.supportNote} onChange={e => setProfile({ ...profile, supportNote: e.target.value })} placeholder="Add a note for your own reference"/></label>
              </div>
              <div className="wu-actions"><button className="wu-primary" onClick={saveProfile}><Save size={15}/>{saved ? "Saved" : "Save browser profile"}</button><span>{saved ? "Saved on this device." : "Stored locally in this browser only."}</span></div>
            </div>
          )}

          {section === "notifications" && (
            <div className="wu-stack">
              <div className="wu-notice-row"><span className="wu-notice-icon"><Sparkles size={18}/></span><div><div className="wu-notice-meta">WORKSPACE ANNOUNCEMENT · GENERAL</div><strong>Workspace toolkit is available</strong><p>Use the new profile, developer resources, support preparation and preference panels to organize your workspace.</p></div><span className="wu-new-pill">NEW</span></div>
              <div className="wu-notice-row"><span className="wu-notice-icon"><ShieldCheck size={18}/></span><div><div className="wu-notice-meta">SECURITY REMINDER</div><strong>Protect your account</strong><p>Use a unique password, keep sign-in access private and review connected services regularly.</p></div></div>
              <div className="wu-actions"><button className="wu-secondary" onClick={() => setNoticeRead(true)}><Check size={15}/>{noticeRead ? "Updates reviewed" : "Mark updates as reviewed"}</button></div>
              <p className="wu-footnote">These are general workspace announcements, not payment or bank notifications.</p>
            </div>
          )}

          {section === "developer" && (
            <div className="wu-stack">
              <div className="wu-intro-card"><div className="wu-icon-box"><BookOpen size={20}/></div><div><h3>Developer resources</h3><p>Open the existing API documentation and integration tools. This panel does not change API credentials or webhook configuration.</p></div></div>
              <button className="wu-resource" onClick={onOpenApiDocs}><span className="wu-resource-icon"><Code2 size={18}/></span><span><strong>API & documentation</strong><small>Open the existing API tools and integration guide.</small></span><ChevronRight size={17}/></button>
              <button className="wu-resource" onClick={() => copyText("Keep API secrets server-side. Never embed secret keys in browser code or public repositories.")}><span className="wu-resource-icon"><ShieldCheck size={18}/></span><span><strong>Credential safety checklist</strong><small>Copy a short reminder for your development notes.</small></span><Clipboard size={16}/></button>
              <div className="wu-note"><ExternalLink size={17}/><p><strong>Before going live</strong><br/>Review the current integration documentation and test changes in a non-production environment. Payment behavior is intentionally outside this upgrade.</p></div>
            </div>
          )}

          {section === "support" && (
            <div className="wu-stack">
              <div className="wu-intro-card"><div className="wu-icon-box"><CircleHelp size={20}/></div><div><h3>Prepare a support request</h3><p>Write down the issue and export a text file to share through your chosen support channel.</p></div></div>
              <label className="wu-field-label">Topic<select value={supportTopic} onChange={e => setSupportTopic(e.target.value)}><option>General workspace help</option><option>Account access</option><option>Dashboard display issue</option><option>Developer documentation</option><option>Feature suggestion</option></select></label>
              <label className="wu-field-label">Describe what you need<textarea rows={6} value={supportMessage} onChange={e => setSupportMessage(e.target.value)} placeholder="Describe the issue, what you expected and what happened."/></label>
              <div className="wu-actions"><button className="wu-primary" onClick={downloadSupportDraft}><Download size={15}/>Export support request</button><span>No message is sent automatically.</span></div>
            </div>
          )}

          {section === "preferences" && (
            <div className="wu-stack">
              <div className="wu-preference-row"><div><strong>Appearance</strong><p>Choose a simple presentation for workspace tools.</p></div><div className="wu-choice"><button className={appearance === "light" ? "selected" : ""} onClick={() => savePreferences(density, "light")}><Palette size={14}/>Light</button><button className={appearance === "system" ? "selected" : ""} onClick={() => savePreferences(density, "system")}>System</button></div></div>
              <div className="wu-preference-row"><div><strong>Content spacing</strong><p>Adjust the spacing of workspace tool panels.</p></div><div className="wu-choice"><button className={density === "comfortable" ? "selected" : ""} onClick={() => savePreferences("comfortable", appearance)}>Comfortable</button><button className={density === "compact" ? "selected" : ""} onClick={() => savePreferences("compact", appearance)}>Compact</button></div></div>
              <div className="wu-note"><Search size={17}/><p><strong>Preference scope</strong><br/>These preferences affect only this workspace tools panel and are saved in this browser. They do not alter checkout or payment screens.</p></div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
