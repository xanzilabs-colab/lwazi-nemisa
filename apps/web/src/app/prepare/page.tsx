"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, Bell, CalendarClock, Check, ExternalLink, Trash2 } from "lucide-react";
import { useVulaStore } from "@/lib/store";
import type { SavedChecklist } from "@/lib/types";
import { getSupabaseClient } from "@/lib/supabase";
import type { Job } from "@/lib/apply/jobs";
import { allDemoListings, getListingCover, isListing, listingLocationLabel, type Listing } from "@/lib/opportunities";
import { dateAfterDays } from "@/lib/dates";
import { useReferenceDate } from "@/lib/use-reference-date";
import { PageHero } from "@/components/PageHero";
import { BagIcon, CheckCircleIcon, ClockIcon, DoorIcon, PinIcon, SaveIcon, ShieldIcon } from "@/components/LwaziIcons";

function formatDeadline(deadline: string | null): string {
  if (!deadline) return "No deadline";
  const date = new Date(`${deadline}T12:00:00`);
  return Number.isNaN(date.getTime()) ? deadline : date.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

function getDefaultReminder(deadline: string | null): string {
  if (!deadline) return "";
  const date = new Date(`${deadline}T09:00:00`);
  date.setDate(date.getDate() - 1);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function reminderIsFuture(remindAt: Date): boolean {
  return remindAt.getTime() > Date.now();
}

function daysUntil(deadline: string | null): number | null {
  if (!deadline) return null;
  const date = new Date(`${deadline.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
}

function deadlineInfo(deadline: string | null) {
  const days = daysUntil(deadline);
  if (days === null || days < 0 || !deadline) return null;
  const date = new Date(`${deadline.slice(0, 10)}T00:00:00`);
  return {
    day: date.toLocaleDateString("en-ZA", { day: "numeric" }),
    month: date.toLocaleDateString("en-ZA", { month: "short" }).toUpperCase(),
    days,
  };
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function subscribeToLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function ProviderLogo({ listing }: { listing: Listing }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="logo" aria-hidden="true">
      {failed
        ? <b>{initials(listing.name)}</b>
        : <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(listing.domain)}&sz=128`} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </div>
  );
}

const STEPS = ["Read the details", "Check you qualify", "Gather your documents", "Fill in the form", "Submit on the official site"];

export default function PreparePage() {
  const { checklists, updateChecklistItem, updateChecklist, removeChecklist, profile, setProfile } = useVulaStore();
  const saved = useVulaStore((state) => state.saved);
  const progress = useVulaStore((state) => state.prog);
  const applied = useVulaStore((state) => state.done);
  const saver = useVulaStore((state) => state.saver);
  const setLegacy = useVulaStore((state) => state.setLegacy);
  const referenceDate = useReferenceDate();
  const [banner, setBanner] = useState("");
  const [applicationJobs, setApplicationJobs] = useState<Job[]>([]);
  const search = useSyncExternalStore(subscribeToLocation, () => window.location.search, () => "");
  const requestedTab = new URLSearchParams(search).get("tab");
  const [selectedApplicationTab, setSelectedApplicationTab] = useState<"saved" | "progress" | "applied" | null>(null);
  const applicationTab = selectedApplicationTab ?? (requestedTab === "applied" ? "applied" : "progress");
  const [opportunities, setOpportunities] = useState<Listing[]>(allDemoListings);
  const [opportunityError, setOpportunityError] = useState("");

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    if (!client) return () => { active = false; };
    void (async () => {
      try {
        const { data, error } = await client
          .from("verified_listings")
          .select("id,name,domain,title,blurb,deadline,kind,apply_url,source_url,requirements")
          .order("created_at", { ascending: false })
          .limit(100);
        if (!active) return;
        if (error) {
          setOpportunityError(`Could not load saved opportunity details: ${error.message}`);
          return;
        }
        const byId = new Map(allDemoListings.map((listing) => [listing.id, listing]));
        for (const listing of (data ?? []).filter(isListing)) byId.set(listing.id, listing);
        setOpportunities([...byId.values()]);
      } catch (error: unknown) {
        if (active) setOpportunityError(error instanceof Error ? error.message : "Could not load saved opportunity details.");
      }
    })();
    return () => { active = false; };
  }, []);

  // Same deadline logic as Discover so calendar badges match
  const listingById = useMemo(() => new Map(
    opportunities.map((listing) => [
      listing.id,
      listing.daysUntilClose === undefined || !referenceDate
        ? listing
        : { ...listing, deadline: dateAfterDays(referenceDate, listing.daysUntilClose) },
    ]),
  ), [opportunities, referenceDate]);

  const savedIds = [...new Set(saved)];
  const progressIds = Object.keys(progress).filter((id) => (progress[id] ?? 0) > 0 && !applied.includes(id));
  const appliedIds = [...new Set(applied)];
  const applicationIds = applicationTab === "saved" ? savedIds : applicationTab === "progress" ? progressIds : appliedIds;

  const closingSoonCount = [...new Set([...savedIds, ...progressIds])].filter((id) => {
    const listing = listingById.get(id);
    const days = listing ? (listing.daysUntilClose ?? daysUntil(listing.deadline)) : null;
    return days !== null && days >= 0 && days <= 7;
  }).length;

  const continueApplication = (id: string) => {
    setLegacy({ prog: { ...progress, [id]: Math.min(5, (progress[id] ?? 0) + 1) } });
  };

  const markApplied = (id: string) => {
    setLegacy({
      done: applied.includes(id) ? applied : [...applied, id],
      prog: Object.fromEntries(Object.entries(progress).filter(([listingId]) => listingId !== id)),
    });
    setSelectedApplicationTab("applied");
  };

  useEffect(() => {
    const loadJobs = async () => {
      const client = getSupabaseClient();
      if (!client) return;
      const session = (await client.auth.getSession()).data.session;
      if (!session) return;
      const { data, error } = await client
        .from("application_jobs")
        .select("id,status,current_step,message,log,needs_user,ready_for_review,cancelled,submitted,error,organization,opportunity_title,updated_at")
        .eq("user_id", session.user.id)
        .order("updated_at", { ascending: false })
        .limit(20);
      if (error || !data) return;
      setApplicationJobs(data.map((row) => ({
        id: row.id,
        status: row.status as Job["status"],
        step: row.current_step,
        msg: row.message,
        log: Array.isArray(row.log) ? row.log as string[] : [],
        updated: new Date(row.updated_at).getTime(),
        cancel: row.cancelled,
        organization: row.organization ?? undefined,
        title: row.opportunity_title ?? undefined,
      })));
    };
    void loadJobs();
  }, []);

  const documentsReady = useMemo(() => {
    const checklistDocuments = new Set<string>();
    const ready = new Set<string>();
    for (const checklist of checklists) {
      for (const item of checklist.items) {
        if (item.kind === "document") {
          checklistDocuments.add(item.label);
          if (item.done) ready.add(item.label);
        }
      }
    }
    for (const document of profile.documents_ready ?? []) {
      if (!checklistDocuments.has(document)) ready.add(document);
    }
    return [...ready];
  }, [checklists, profile.documents_ready]);

  useEffect(() => {
    if (JSON.stringify(documentsReady) !== JSON.stringify(profile.documents_ready ?? [])) {
      setProfile({ ...profile, documents_ready: documentsReady });
    }
  }, [documentsReady, profile, setProfile]);

  useEffect(() => {
    const checkDueReminders = () => {
      for (const checklist of checklists) {
        if (!checklist.remindAt || new Date(checklist.remindAt).getTime() > Date.now()) continue;
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Lwazi deadline reminder", { body: `Time to review: ${checklist.title}` });
        } else {
          setBanner(`Reminder: review ${checklist.title}`);
        }
        updateChecklist(checklist.id, { remindAt: undefined });
      }
    };
    const firstCheck = window.setTimeout(checkDueReminders, 0);
    const timer = window.setInterval(checkDueReminders, 30_000);
    return () => {
      window.clearTimeout(firstCheck);
      window.clearInterval(timer);
    };
  }, [checklists, updateChecklist]);

  const scheduleReminder = async (checklist: SavedChecklist, value: string) => {
    if (!value) {
      updateChecklist(checklist.id, { remindAt: undefined });
      setBanner("Reminder removed.");
      return;
    }
    const remindAt = new Date(value);
    if (Number.isNaN(remindAt.getTime()) || !reminderIsFuture(remindAt)) {
      setBanner("Choose a reminder time in the future.");
      return;
    }
    updateChecklist(checklist.id, { remindAt: remindAt.toISOString() });
    if (!("Notification" in window)) {
      setBanner("Reminder saved. Browser notifications are unavailable, so keep this date in your checklist.");
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") permission = await Notification.requestPermission();
    setBanner(permission === "granted"
      ? "Reminder saved. Keep Lwazi open for a browser notification at the selected time."
      : "Reminder saved in Prepare. Notifications are blocked; check this page before the deadline.");
  };

  const notifyNow = (title: string) => {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Lwazi deadline reminder", { body: `Time to review: ${title}` });
    } else {
      setBanner(`Reminder: review ${title}`);
    }
  };

  const renderApplicationCard = (id: string, index: number) => {
    const listing = listingById.get(id);
    const checklist = checklists.find((item) => item.id === `listing-${id}`);
    const title = listing?.title ?? checklist?.title ?? "Opportunity no longer listed";
    const step = Math.min(progress[id] ?? 0, 5);
    const deadline = deadlineInfo(listing?.deadline ?? null);
    const detailHref = `/opportunities/${encodeURIComponent(id)}/`;
    const officialUrl = listing?.apply_url ?? listing?.source_url ?? null;
    const status = applicationTab === "applied" ? "Applied" : applicationTab === "progress" ? `Step ${step} of 5` : "Saved";
    const isDemo = listing ? listing.id.startsWith("demo") || /^(demo|localhost|127\.0\.0\.1)/i.test(listing.domain) : false;

    return (
      <article className={`card apc${applicationTab === "applied" ? " dn" : ""}${saver ? " text-only" : ""}`} key={`${applicationTab}-${id}`}>
        {!saver && (
          <div className={`media${listing ? "" : " apc-placeholder-media"}`}>
            <div className="cover">
              {listing && <img loading="lazy" referrerPolicy="no-referrer" src={getListingCover(listing, index)} alt="" />}
              <div className="ver">{listing ? (isDemo ? "Demo listing" : listing.source_url ? <><CheckCircleIcon /> Source listed</> : "Source not linked") : "Listing details unavailable"}</div>
            </div>
            {listing && (
              <>
                <div className={`cal${deadline && deadline.days >= 30 ? " ok" : ""}${deadline && deadline.days <= 7 ? " hot" : ""}`} aria-label={deadline ? `Closes ${deadline.day} ${deadline.month}, ${deadline.days} days left` : "Closing date not listed"}>
                  <i aria-hidden="true" />
                  <b>{deadline?.day ?? "TBC"}</b>
                  <em>{deadline?.month ?? "DATE TBC"}</em>
                  <small>{deadline ? (deadline.days === 0 ? "Closes today" : `${deadline.days} days left`) : "Date not listed"}</small>
                </div>
                <ProviderLogo listing={listing} />
              </>
            )}
          </div>
        )}
        <div className="body">
          <div className="nm"><b>{listing?.name ?? checklist?.organization ?? "Saved opportunity"}</b><small>{status}</small></div>
          <h2>{listing ? <Link className="tl" href={detailHref}>{title}</Link> : title}</h2>
          {saver && listing && (
            <p className="d saver-deadline">
              {deadline ? `Closes ${deadline.day} ${deadline.month} · ${deadline.days === 0 ? "today" : `${deadline.days} days left`}` : "Closing date unavailable"}
            </p>
          )}
          {applicationTab === "saved" && listing && <p className="d">{listing.blurb}</p>}
          {applicationTab === "saved" && listing && (
            <div className="chips"><span><PinIcon /> {listingLocationLabel(listing)}</span><span><BagIcon /> {listing.kind}</span></div>
          )}
          {applicationTab === "progress" && (
            <div className="trk">
              <div className="trk-h"><b>Step {step} of 5</b><span>{step ? STEPS[step - 1] : "Ready to begin"}</span></div>
              <div className="trk-bar" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((current) => <i className={current < step ? "f" : current === step ? "c" : ""} key={current} />)}
              </div>
            </div>
          )}
          {applicationTab === "applied" && <div className="okp"><Check size={15} aria-hidden="true" /> Marked as applied</div>}
          {applicationTab === "applied" && <p className="d">Now wait for the official reply from {listing?.name ?? "the provider"}.</p>}
        </div>
        {applicationTab === "saved" && (
          <div className="acts">
            <button className="g" type="button" onClick={() => {
              setLegacy({ prog: { ...progress, [id]: Math.max(progress[id] ?? 0, 1) } });
              setSelectedApplicationTab("progress");
            }}><DoorIcon /> Guide me</button>
            <button type="button" onClick={() => setLegacy({ saved: saved.filter((savedId) => savedId !== id) })}><SaveIcon /> Remove</button>
            {listing ? <Link href={detailHref}>Details</Link> : <span />}
          </div>
        )}
        {applicationTab === "progress" && (
          <div className="acts k2">
            {step >= 5 && officialUrl
              ? <a className="g" href={officialUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Official site</a>
              : <button className="g" type="button" onClick={() => continueApplication(id)}>Continue <ArrowRight size={16} aria-hidden="true" /></button>}
            <button type="button" onClick={() => markApplied(id)}><Check size={16} aria-hidden="true" /> I’ve applied</button>
          </div>
        )}
        {applicationTab === "applied" && listing && <div className="acts k1"><Link href={detailHref}>View details</Link></div>}
      </article>
    );
  };

  return (
    <section className="stack applications-page" aria-labelledby="applications-heading">
      <PageHero
        id="applications-heading"
        title="My applications"
        sub="Everything you’ve saved, started and sent, in one place."
        stats={[
          { value: progressIds.length, label: "In progress" },
          { value: closingSoonCount, label: "Closing this week" },
        ]}
        pill={<div className="soon"><ClockIcon /> Closing soon: {closingSoonCount}</div>}
      >
        <div className="seg three applications-tabs" role="tablist" aria-label="Application status">
          {([
            ["saved", "Saved", savedIds.length],
            ["progress", "In progress", progressIds.length],
            ["applied", "Applied", appliedIds.length],
          ] as const).map(([id, label, count]) => (
            <button key={id} type="button" role="tab" aria-selected={applicationTab === id} className={applicationTab === id ? "on" : ""} onClick={() => setSelectedApplicationTab(id)}>
              {label}<em>{count}</em>
            </button>
          ))}
        </div>
      </PageHero>
      {banner && <div className="message message-success" role="status">{banner}</div>}
      {opportunityError && <p className="message message-warning" role="alert">{opportunityError}</p>}
      <div className="applications-list">
        {applicationIds.length === 0 ? (
          <div className="emp applications-empty">
            <div className="ic"><SaveIcon size={32} /></div>
            <h3>{applicationTab === "saved" ? "Nothing saved yet" : applicationTab === "progress" ? "No applications started" : "Nothing marked as applied yet"}</h3>
            <p>{applicationTab === "saved"
              ? "Save an opportunity and it will wait for you here."
              : applicationTab === "progress"
                ? "Choose “Guide me” on an opportunity to track your next steps."
                : "Demo submissions appear here automatically. For applications on a provider’s site, mark them as applied to track them here."}</p>
            <Link className="btn" href="/">Browse opportunities</Link>
          </div>
        ) : applicationIds.map(renderApplicationCard)}
      </div>
      {applicationJobs.length > 0 && (
        <section className="card">
          <p className="eyebrow">Application status</p>
          {applicationJobs.map((job) => (
            <div className="application-job-row" key={job.id}>
              <span className={`apply-status apply-status-${job.status}`}>{job.status.replace("_", " ")}</span>
              <div><strong>{job.step}</strong><p className="small muted">{job.msg}</p></div>
            </div>
          ))}
        </section>
      )}
      {checklists.length > 0 && (
        <section className="applications-checklists" aria-labelledby="checklists-heading">
          <h2 id="checklists-heading">Saved checklists</h2>
          {checklists.map((checklist) => {
            const done = checklist.items.filter((item) => item.done).length;
            const percent = checklist.items.length ? Math.round((done / checklist.items.length) * 100) : 0;
            return (
              <article className="card" key={checklist.id}>
                <div className="row row-between">
                  <div><p className="eyebrow">{checklist.kind}</p><h2>{checklist.title}</h2><p className="small muted">{checklist.organization}</p></div>
                  <div className="progress-circle" style={{ "--progress": `${percent}%` } as CSSProperties} aria-label={`${done} of ${checklist.items.length} checklist items complete`}>
                    <div className="progress-circle-inner">{done}/{checklist.items.length}</div>
                  </div>
                </div>
                <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
                {checklist.deadline && <div className="pill"><CalendarClock size={15} aria-hidden="true" /> Closing {formatDeadline(checklist.deadline)}</div>}
                <div className="check-list">
                  {checklist.items.map((item) => (
                    <label className={`check-row${item.done ? " checked" : ""}`} key={item.id}>
                      <input type="checkbox" checked={item.done} onChange={(event) => updateChecklistItem(checklist.id, item.id, event.target.checked)} />
                      <span>{item.label}{item.kind === "document" && !item.done && <span className="pill v-needs" style={{ marginLeft: 8 }}>Not ready</span>}</span>
                    </label>
                  ))}
                </div>
                {checklist.deadline && (
                  <div className="stack">
                    <label className="label" htmlFor={`reminder-${checklist.id}`}>Remind me
                      <input
                        id={`reminder-${checklist.id}`}
                        className="field"
                        type="datetime-local"
                        value={checklist.remindAt ? new Date(new Date(checklist.remindAt).getTime() - new Date(checklist.remindAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : getDefaultReminder(checklist.deadline)}
                        onChange={(event) => void scheduleReminder(checklist, event.target.value)}
                      />
                    </label>
                    {checklist.remindAt && <button className="button button-secondary button-small" type="button" onClick={() => notifyNow(checklist.title)}><Bell size={16} aria-hidden="true" /> Remind me now</button>}
                  </div>
                )}
                {checklist.officialUrl && <a className="button button-secondary button-block" href={checklist.officialUrl} target="_blank" rel="noopener noreferrer">Open the official page</a>}
                <button className="button button-ghost button-small" type="button" onClick={() => removeChecklist(checklist.id)}><Trash2 size={16} aria-hidden="true" /> Remove checklist</button>
              </article>
            );
          })}
        </section>
      )}
      <div className="fine applications-disclaimer">
        <span className="sh"><ShieldIcon /></span>
        <span>Lwazi reminders are best-effort browser notifications. Applying always happens on the official page.</span>
      </div>
    </section>
  );
}