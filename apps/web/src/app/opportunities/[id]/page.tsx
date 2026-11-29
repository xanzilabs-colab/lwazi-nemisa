"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Bookmark, CalendarDays, Check, FileText, MapPin, Share2, ShieldCheck } from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { useVulaStore } from "@/lib/store";
import { allDemoListings, isListing, listingLocationLabel, type Listing } from "@/lib/opportunities";
import { dateAfterDays } from "@/lib/dates";
import { useReferenceDate } from "@/lib/use-reference-date";

type DetailTab = "about" | "eligibility" | "documents" | "steps";

const cover = "https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&h=560&q=75";

function getDeadline(deadline: string | null) {
  if (!deadline) return null;
  const date = new Date(`${deadline.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
  return {
    day: date.toLocaleDateString("en-ZA", { day: "numeric" }),
    month: date.toLocaleDateString("en-ZA", { month: "short" }).toUpperCase(),
    days,
  };
}

export default function OpportunityDetailsPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const initialDemoListing = allDemoListings.find((listing) => listing.id === id) ?? null;
  const [listing, setListing] = useState<Listing | null>(initialDemoListing);
  const [loading, setLoading] = useState(initialDemoListing ? false : isSupabaseConfigured);
  const [error, setError] = useState(initialDemoListing ? "" : isSupabaseConfigured() ? "" : "Opportunity details are unavailable until cloud data is configured.");
  const [activeTab, setActiveTab] = useState<DetailTab>("about");
  const [shareMessage, setShareMessage] = useState("");
  const referenceDate = useReferenceDate();
  const saved = useVulaStore((state) => state.saved);
  const progress = useVulaStore((state) => state.prog);
  const documents = useVulaStore((state) => state.docs);
  const setLegacy = useVulaStore((state) => state.setLegacy);

  useEffect(() => {
    if (allDemoListings.some((listing) => listing.id === id)) return;
    let active = true;
    const client = getSupabaseClient();
    if (!client) return () => { active = false; };

    void (async () => {
      try {
        const { data, error: queryError } = await client
          .from("verified_listings")
          .select("id,name,domain,title,blurb,deadline,kind,apply_url,source_url,requirements")
          .eq("id", id)
          .maybeSingle();
        if (!active) return;
        if (queryError) {
          setError(`Could not load this opportunity: ${queryError.message}`);
        } else if (isListing(data)) {
          setListing(data);
        } else {
          setError("This opportunity is no longer available.");
        }
        setLoading(false);
      } catch (queryError: unknown) {
        if (!active) return;
        setError(queryError instanceof Error ? queryError.message : "Could not load this opportunity.");
        setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [id]);

  const startApply = () => {
    if (!listing?.apply_url) return;
    setLegacy({ prog: { ...progress, [listing.id]: Math.max(progress[listing.id] ?? 0, 1) } });
    window.dispatchEvent(new CustomEvent("lwazi-apply", { detail: { url: listing.apply_url } }));
  };

  const addCalendarReminder = () => {
    if (!listing || !displayDeadline) {
      setShareMessage("No closing date is listed, so a calendar reminder can’t be created.");
      return;
    }
    const datePart = displayDeadline.slice(0, 10).replaceAll("-", "");
    if (!/^\d{8}$/.test(datePart)) {
      setShareMessage("The listed closing date is invalid, so a calendar reminder can’t be created.");
      return;
    }
    const escapeIcs = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const title = escapeIcs(listing.title);
    const event = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Lwazi//Opportunity reminders//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(listing.id)}-${stamp.replace(/[^0-9]/g, "")}@lwazi`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${datePart}T090000`,
      `DTEND:${datePart}T100000`,
      `SUMMARY:${escapeIcs(`Closing date: ${listing.title}`)}`,
      `DESCRIPTION:${escapeIcs(`Confirm the closing date and requirements on ${listing.name}'s official page before applying.`)}`,
      ...["-P14D", "-P7D", "-P3D", "PT0M"].map((trigger) => [
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${title} closing date reminder`,
        `TRIGGER:${trigger}`,
        "END:VALARM",
      ].join("\r\n")),
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([event], { type: "text/calendar;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `lwazi-${listing.id}.ics`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setShareMessage("Calendar reminder downloaded. Open the .ics file to add its deadline alerts.");
  };

  const toggleSaved = () => {
    if (!listing) return;
    setLegacy({ saved: saved.includes(listing.id) ? saved.filter((value) => value !== listing.id) : [...saved, listing.id] });
  };

  const share = async () => {
    if (!listing) return;
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: listing.title, url });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareMessage("Opportunity link copied.");
      } else setShareMessage("Sharing is not available on this device.");
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      setShareMessage(shareError instanceof Error ? `Could not share this opportunity: ${shareError.message}` : "Could not share this opportunity.");
    }
  };

  const displayDeadline = listing && listing.daysUntilClose !== undefined && referenceDate
    ? dateAfterDays(referenceDate, listing.daysUntilClose)
    : listing?.deadline ?? null;
  const deadline = listing ? getDeadline(displayDeadline) : null;
  const isSaved = Boolean(listing && saved.includes(listing.id));
  const isDemoApplication = Boolean(listing?.id.startsWith("demo-") && listing.apply_url === "/mock-funder");
  const tabs: { id: DetailTab; label: string }[] = [
    { id: "about", label: "Overview" },
    { id: "eligibility", label: "Eligibility" },
    { id: "documents", label: "Documents" },
    { id: "steps", label: "Steps" },
  ];

  return (
    <main className="dmain">
      {loading && <div className="emp" role="status">Loading opportunity details…</div>}
      {!loading && error && <div className="message message-warning" role="alert">{error}</div>}
      {!loading && listing && (
        <>
          <div className="media">
            <div className="cover" style={{ backgroundImage: `linear-gradient(115deg,#145a3f66,#145a3f99),url("${cover}")` }}>
              <img src={cover} alt="" />
              <span className="ver">{listing.source_url && <Check size={14} aria-hidden="true" />} {listing.source_url ? "Source listed" : "Source not linked"}</span>
            </div>
            <div className={`cal${deadline && deadline.days >= 30 ? " ok" : ""}${deadline && deadline.days <= 7 && deadline.days >= 0 ? " hot" : ""}`} aria-label={deadline ? `Closing ${deadline.day} ${deadline.month}` : "Closing date not listed"}>
              <i aria-hidden="true" /><b>{deadline?.day ?? "TBC"}</b><em>{deadline?.month ?? "DATE TBC"}</em>
              <small>{deadline ? (deadline.days < 0 ? "Deadline passed" : deadline.days === 0 ? "Closes today" : `${deadline.days} days left`) : "Date not listed"}</small>
            </div>
            <div className="logo" aria-hidden="true">{listing.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("")}</div>
          </div>

          <div className="body dtop">
            <div className="nm"><b>{listing.name}</b><small>{listing.id.startsWith("demo") ? "Demo listing · verify on the provider" : listing.domain}</small></div>
            <h1 className="dh1">{listing.title}</h1>
            <div className="chips"><span><MapPin size={14} aria-hidden="true" /> {listingLocationLabel(listing)}</span><span>{listing.kind}</span></div>
          </div>

          {shareMessage && <p className="message" role="status">{shareMessage}</p>}

          <div className="dcols">
            <aside className="dside">
              <div className="gl">
                <div className="gt"><span className="gi"><CalendarDays size={18} aria-hidden="true" /></span><span className="gx"><small>Closing date</small>                <b className={deadline && deadline.days >= 0 && deadline.days <= 7 ? "hot" : ""}>{displayDeadline ?? "Not listed"}</b></span></div>
                <div className="gt"><span className="gi"><MapPin size={18} aria-hidden="true" /></span><span className="gx"><small>Location</small><b>{listingLocationLabel(listing)}</b></span></div>
                {listing.source_url && <a className="gt" href={listing.source_url} target="_blank" rel="noopener noreferrer"><span className="gi"><ShieldCheck size={18} aria-hidden="true" /></span><span className="gx"><small>Provider source</small><b>{listing.domain}</b></span></a>}
              </div>
              <div className="dact">
                {isDemoApplication
                  ? <Link
                      className="dg"
                      href={`/mock-funder/?listingId=${encodeURIComponent(listing.id)}&guided=1`}
                      onClick={() => setLegacy({ prog: { ...progress, [listing.id]: Math.max(progress[listing.id] ?? 0, 1) } })}
                    >Apply with Lwazi · Demo <ArrowRight size={17} aria-hidden="true" /></Link>
                  : <button
                      className="dg"
                      type="button"
                      onPointerDown={(event) => {
                        if (event.pointerType && !listing.apply_url) return;
                        event.preventDefault();
                        startApply();
                      }}
                      onClick={(event) => {
                        if (event.detail === 0) startApply();
                      }}
                      disabled={!listing.apply_url}
                    >Open official application <ArrowRight size={17} aria-hidden="true" /></button>}
                <button className={`di${isSaved ? " on" : ""}`} type="button" onClick={toggleSaved} aria-pressed={isSaved}><Bookmark size={18} aria-hidden="true" /><span className="lb">{isSaved ? "Saved" : "Save"}</span></button>
                <button className="di" type="button" onClick={() => void share()}><Share2 size={18} aria-hidden="true" /><span className="lb">Share</span></button>
              </div>
              {listing.apply_url && <p className="small">{listing.id.startsWith("demo-") ? "Opens a Lwazi demonstration form; it never contacts the provider." : "Opens in a new tab in this browser; Lwazi will not autofill or submit the form."}</p>}
            </aside>

            <section className="dmainc">
              <div className="dtabs" role="tablist" aria-label="Opportunity details">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    id={`opportunity-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    aria-controls="opportunity-tab-panel"
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    className={activeTab === tab.id ? "on" : ""}
                    onClick={() => setActiveTab(tab.id)}
                  >{tab.label}{tab.id === "documents" && <em>{listing.requirements.length}</em>}</button>
                ))}
              </div>

              <div className="dpanel" id="opportunity-tab-panel" role="tabpanel" aria-labelledby={`opportunity-tab-${activeTab}`} tabIndex={0}>
                {activeTab === "about" && (
                  <>
                    <p className="dp">{listing.blurb}</p>
                    <h2 className="dsub">{listing.id.startsWith("demo-") ? "Sample requirements for this demo" : "Requirements listed by the provider"}</h2>
                    {listing.requirements.length
                      ? <ul className="dgood">{listing.requirements.map((requirement) => <li key={requirement}><FileText size={17} aria-hidden="true" /><span>{requirement}</span></li>)}</ul>
                      : <p className="dp">No requirements are listed here. Confirm eligibility and required documents on the provider’s official page.</p>}
                  </>
                )}
                {activeTab === "eligibility" && (
                  <>
                    <h2 className="dsub">Check your eligibility</h2>
                    {listing.curation ? (
                      <div className="demo-criteria">
                        <p className="dp">{listing.curation.minimumAverage > 0
                          ? <>Minimum average: <b>{listing.curation.minimumAverage}%</b></>
                          : "No sample average threshold is set for this broad demo."}</p>
                        {Object.entries(listing.curation.subjectMinimums ?? {}).length > 0 && (
                          <ul>{Object.entries(listing.curation.subjectMinimums ?? {}).map(([subject, minimum]) => <li key={subject}>{subject}: {minimum}% or higher</li>)}</ul>
                        )}
                        <p className="dp">Fields: {listing.curation.fields.includes("*") ? "Open to all study and career fields" : listing.curation.fields.join(", ")}</p>
                        <small>Demo criteria only; they are not verified provider requirements. Check the provider’s official page before applying.</small>
                      </div>
                    ) : (
                      <p className="dp">Eligibility criteria have not been independently confirmed in this listing. Review the provider’s official page before deciding to apply.</p>
                    )}
                    {listing.source_url && <a className="dlink" href={listing.source_url} target="_blank" rel="noopener noreferrer">Check the official provider page <ArrowRight size={15} aria-hidden="true" /></a>}
                  </>
                )}
                {activeTab === "documents" && (
                  <>
                    <h2 className="dsub">{listing.id.startsWith("demo-") ? "Sample document list" : "Provider-listed requirements"}</h2>
                    {listing.requirements.length
                      ? <ul className="dcrit">{listing.requirements.map((requirement, index) => {
                          const checked = Boolean(documents[listing.id]?.[index]);
                          return (
                            <li key={requirement}>
                              <label className="check-row">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = [...(documents[listing.id] ?? [])];
                                    next[index] = !checked;
                                    setLegacy({ docs: { ...documents, [listing.id]: next } });
                                  }}
                                />
                                <span><FileText size={14} aria-hidden="true" /> {requirement}</span>
                              </label>
                            </li>
                          );
                        })}</ul>
                      : <p className="dp">No requirements are listed here. Check the official application page for current document requirements.</p>}
                    {listing.requirements.length > 0 && <p className="dp">{listing.requirements.filter((_, index) => documents[listing.id]?.[index]).length} of {listing.requirements.length} items ready. This checklist is saved on this device.</p>}
                    <p className="dp">Match your documents to the provider’s official instructions before applying.</p>
                    <Link className="dlink" href="/profile/personal-information/#documents">Manage your private documents <ArrowRight size={15} aria-hidden="true" /></Link>
                  </>
                )}
                {activeTab === "steps" && (
                  <>
                    <h2 className="dsub">How to apply</h2>
                    <ol className="dsteps">
                      {listing.id.startsWith("demo-") ? (
                        <>
                          <li><span className="sn">1</span><span>Review the sample opportunity and eligibility criteria; these details are not provider-verified.</span></li>
                          <li><span className="sn">2</span><span>Use the Lwazi demo form to see how profile details and documents can be prepared.</span></li>
                          <li><span className="sn">3</span><span>For a real application, use the provider’s website and confirm its current instructions there.</span></li>
                        </>
                      ) : (
                        <>
                          <li><span className="sn">1</span><span>Confirm the opportunity details and eligibility on the provider’s official page.</span></li>
                          <li><span className="sn">2</span><span>Prepare the documents the provider asks for.</span></li>
                          <li><span className="sn">3</span><span>Complete and submit the application on the provider’s official site.</span></li>
                        </>
                      )}
                    </ol>
                  </>
                )}
              </div>

              <div className="rmd"><span className="rmi"><CalendarDays size={18} aria-hidden="true" /></span><div><b>Never miss the deadline</b><small>Alerts 14, 7 and 3 days before, and on the morning it closes.</small></div><button className="rmb" type="button" onClick={addCalendarReminder}>Add to calendar</button></div>
              <div className="dnote"><ShieldCheck size={18} aria-hidden="true" /><span>{listing.id.startsWith("demo-")
                ? "This is an interactive demo, not the provider’s website. Your details and documents are not submitted to the provider."
                : "You apply on the official site. Lwazi helps you prepare. Requirements can change, so confirm them there."}</span></div>
            </section>
          </div>
        </>
      )}
    </main>
  );
}
