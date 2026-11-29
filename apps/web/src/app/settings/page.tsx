"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, Trash2, Upload } from "lucide-react";
import { getAppData, useVulaStore } from "@/lib/store";
import { clearLocalData } from "@/lib/storage";
import { languages } from "@/lib/strings";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { getProfileCompletion } from "@/lib/profileCompletion";
import { AccountAccess } from "@/components/AccountAccess";
import { PushNotificationsCard } from "@/components/PushNotificationsCard";
import { PageHero } from "@/components/PageHero";

const GOALS = ["Get a degree", "Learn a trade", "Get my first job", "Become a teacher", "Study abroad", "Start a business", "Work in tech", "Work in healthcare"];

async function authHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  if (!client) return {};
  const token = (await client.auth.getSession()).data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export default function SettingsPage() {
  const { settings, setSettings, goals, setGoals, ap, profile, saver, ts, hc, rm, setLegacy } = useVulaStore();
  const [notice, setNotice] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState("");
  const [vault, setVault] = useState<Record<string, { name: string; size: number }>>({});
  const [showDev, setShowDev] = useState(false);
  // Developer-only sections: visible in development or with ?dev=1 in the URL
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowDev(process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).get("dev") === "1");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void authHeaders()
      .then((headers) => fetch("/api/vault", { headers }))
      .then((response) => (response.ok ? response.json() : {}))
      .then((data) => {
        if (!active || !data || typeof data !== "object" || Array.isArray(data)) return;
        const entries = Object.entries(data).filter(
          (entry): entry is [string, { name: string; size: number }] => {
            const value = entry[1];
            return !!value && typeof value === "object" &&
              "name" in value && typeof value.name === "string" &&
              "size" in value && typeof value.size === "number";
          },
        );
        setVault(Object.fromEntries(entries));
      })
      .catch(() => { if (active) setVault({}); });
    return () => { active = false; };
  }, []);

  const configured = isSupabaseConfigured();
  const syncError = useVulaStore((state) => state.syncError);
  const completion = getProfileCompletion(
    ap,
    profile.marks ?? {},
    Object.fromEntries(Object.keys(vault).map((key) => [key, true])),
  );
  const profileName = [ap.preferredName || ap.firstName, ap.surname].filter(Boolean).join(" ") || "Set up your profile";
  const avatarInitials = profileName === "Set up your profile"
    ? "L"
    : profileName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");

  const clearDeviceData = async () => {
    if (!window.confirm("Clear the profile, saved checks, and checklists from this device? Supabase cloud rows remain associated with your account.")) return;
    try {
      await clearLocalData();
      const client = getSupabaseClient();
      if (client) {
        const { error: signOutError } = await client.auth.signOut({ scope: "local" });
        if (signOutError) {
          setNotice(`Local data was cleared, but sign-out failed: ${signOutError.message}. Reload and sign in again.`);
          return;
        }
      }
      setNotice("Local data cleared.");
      window.setTimeout(() => window.location.reload(), 600);
    } catch (clearError) {
      setNotice(clearError instanceof Error ? clearError.message : "Could not clear local data.");
    }
  };

  const uploadBackup = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setBackupBusy(true);
    setBackupNotice("");
    try {
      const session = (await client.auth.getSession()).data.session;
      if (!session) throw new Error("Sign in to upload or download a private backup.");
      const path = `${session.user.id}/vula-backup-${new Date().toISOString().replaceAll(":", "-")}.json`;
      const backup = new Blob([JSON.stringify(getAppData(), null, 2)], { type: "application/json" });
      if (backup.size > 1_000_000) throw new Error("This backup is too large for the private Storage bucket.");
      const result = await client.storage.from("user-exports").upload(path, backup, { contentType: "application/json", upsert: false });
      if (result.error) throw new Error(result.error.message);
      setBackupNotice("Private backup uploaded.");
    } catch (backupError) {
      setBackupNotice(backupError instanceof Error ? backupError.message : "Could not upload the private backup.");
    } finally {
      setBackupBusy(false);
    }
  };

  const downloadBackup = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setBackupBusy(true);
    setBackupNotice("");
    try {
      const session = (await client.auth.getSession()).data.session;
      if (!session) throw new Error("Sign in to download a private backup.");
      const files = await client.storage.from("user-exports").list(session.user.id, { limit: 50, sortBy: { column: "created_at", order: "desc" } });
      if (files.error) throw new Error(files.error.message);
      const latest = files.data.find((file) => file.name.startsWith("vula-backup-"));
      if (!latest) throw new Error("No private backup was found for this account.");
      const download = await client.storage.from("user-exports").download(`${session.user.id}/${latest.name}`);
      if (download.error) throw new Error(download.error.message);
      const url = URL.createObjectURL(download.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = latest.name;
      link.click();
      URL.revokeObjectURL(url);
      setBackupNotice("Private backup downloaded.");
    } catch (backupError) {
      setBackupNotice(backupError instanceof Error ? backupError.message : "Could not download the private backup.");
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <section className="stack settings-page">
      <PageHero title="My profile" sub="Your goals and settings, kept private to your account." />

      <Link className="card profile-summary profile-menu-entry" href="/profile/personal-information/">
        <span className="profile-avatar" aria-hidden="true">{avatarInitials}</span>
        <div className="grow profile-summary-body">
          <h2>{profileName}</h2>
          <div className="progress-track" role="progressbar" aria-label="Profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completion.percent}>
            <div className="progress-fill" style={{ width: `${completion.percent}%` }} />
          </div>
          <span className="helper">{completion.percent}% complete · Edit details and documents</span>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
      </Link>

      <AccountAccess id="account" />

      <section className="card">
        <h2>My goals</h2>
        <div className="goal-chips">
          {GOALS.map((goal) => {
            const selected = goals.goals.includes(goal);
            return <button type="button" aria-pressed={selected} className={`pill${selected ? " goal-on" : ""}`} key={goal} onClick={() => {
              const nextGoals = selected ? goals.goals.filter((item) => item !== goal) : [...goals.goals, goal];
              const selectingAbroad = goal === "Study abroad" && !selected && goals.where === "za";
              setGoals({
                ...goals,
                goals: nextGoals,
                where: selectingAbroad ? "abroad" : goals.where,
                countries: selectingAbroad ? [] : goals.countries,
              });
            }}>{goal}</button>;
          })}
        </div>
        <label className="label" htmlFor="study-location">Where do I want to study or work
          <select id="study-location" className="select" value={goals.where} onChange={(event) => setGoals({ ...goals, where: event.target.value as "za" | "africa" | "abroad" })}>
            <option value="za">South Africa</option>
            <option value="africa">Africa</option>
            <option value="abroad">Abroad</option>
          </select>
        </label>
        {goals.where === "abroad" && <div className="goal-chips">{["UK", "USA", "Germany", "Canada", "Australia", "China", "Other"].map((country) => {
          const selected = goals.countries.includes(country);
          return <button type="button" aria-pressed={selected} className={`pill${selected ? " goal-on" : ""}`} key={country} onClick={() => setGoals({ ...goals, countries: selected ? goals.countries.filter((item) => item !== country) : [...goals.countries, country] })}>{country}</button>;
        })}</div>}
      </section>

      <section className="card">
        <h2>Preferences</h2>
        <div className="pref-row">
          <span id="text-size-label">Text size</span>
          <div className="row" role="group" aria-labelledby="text-size-label">
            {(["Normal", "Large", "Largest"] as const).map((label, index) => (
              <button className={`button button-small ${ts === index ? "" : "button-secondary"}`} type="button" key={label} aria-pressed={ts === index} onClick={() => setLegacy({ ts: index })}>{label}</button>
            ))}
          </div>
        </div>
        <label className="check-row"><input type="checkbox" checked={hc} onChange={(event) => setLegacy({ hc: event.target.checked })} /><span>High contrast</span></label>
        <label className="check-row"><input type="checkbox" checked={rm} onChange={(event) => setLegacy({ rm: event.target.checked })} /><span>Reduce motion</span></label>
        <label className="check-row"><input type="checkbox" checked={saver} onChange={(event) => setLegacy({ saver: event.target.checked })} /><span>Data saver <span className="helper">(no cover photos)</span></span></label>
        <label className="check-row"><input type="checkbox" checked={settings.gradeMode} onChange={(event) => setSettings({ gradeMode: event.target.checked })} /><span>Grade 10 to 11 mode</span></label>
        <label className="label" htmlFor="language" id="language">Language
          <select id="language" className="select" value={settings.language} onChange={(event) => setSettings({ language: event.target.value })}>
            {Object.entries(languages).map(([code, language]) => <option value={code} key={code}>{language.name}</option>)}
          </select>
        </label>
      </section>

      <PushNotificationsCard />

      <Link className="research-cta" href="/check/">
        <span className="research-mark"><ArrowRight size={20} aria-hidden="true" /></span>
        <span className="research-copy"><b>Become a youth researcher</b><small>Check listings and help your community</small></span>
        <span className="research-arrow"><ArrowRight size={16} aria-hidden="true" /></span>
      </Link>

      <details className="card fold">
        <summary>Data and backup</summary>
        {configured ? (
          <>
            {syncError && <p className="message message-error">Cloud sync: {syncError}</p>}
            <div className="row wrap">
              <button className="button button-secondary button-small" type="button" disabled={backupBusy} onClick={() => void uploadBackup()}><Upload size={16} aria-hidden="true" /> Upload backup</button>
              <button className="button button-ghost button-small" type="button" disabled={backupBusy} onClick={() => void downloadBackup()}><Download size={16} aria-hidden="true" /> Download latest</button>
            </div>
            {backupNotice && <p className="message" role="status">{backupNotice}</p>}
          </>
        ) : (
          <p className="small muted">Cloud sync is not set up. Lwazi keeps your data in this browser.</p>
        )}
        {showDev && (
          <>
            <label className="label" htmlFor="api-base">API address (developer)
              <input id="api-base" className="field" type="url" value={settings.apiBase} onChange={(event) => setSettings({ apiBase: event.target.value })} placeholder={process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000"} />
            </label>
            <label className="label" htmlFor="admin-token">Admin token (developer)
              <input id="admin-token" className="field" type="password" autoComplete="off" value={settings.adminToken} onChange={(event) => setSettings({ adminToken: event.target.value })} placeholder="Stored only in this browser" />
            </label>
          </>
        )}
        <button className="button button-danger button-small" type="button" onClick={() => void clearDeviceData()}><Trash2 size={16} aria-hidden="true" /> Clear local data</button>
        {notice && <p className="message message-success" role="status">{notice}</p>}
      </details>
    </section>
  );
}