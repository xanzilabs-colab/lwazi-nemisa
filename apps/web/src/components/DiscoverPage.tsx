"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import type { SavedChecklist } from "@/lib/types";
import { getSupabaseClient } from "@/lib/supabase";
import { useVulaStore } from "@/lib/store";
import { allDemoListings, getListingCover, listingLocationLabel, type Listing } from "@/lib/opportunities";
import { dateAfterDays, timeGreeting } from "@/lib/dates";
import { useReferenceDate } from "@/lib/use-reference-date";
import { Logo } from "@/components/Logo";
import { MAX_APPLY_BATCH, toggleBatchSelection } from "@/lib/apply/batch";
import { calculateMarksAverage, curateListings } from "@/lib/curation";
import { Check } from "lucide-react";
import {
  BagIcon, BarsIcon, CamIcon, CheckCircleIcon, ChevIcon, ClockIcon, DoorIcon, DownIcon,
  HomeIcon, ListIcon, MeIcon, PinIcon, SaveIcon, ShareIcon, ShieldIcon, SpeakerIcon,
} from "@/components/LwaziIcons";

const listingResearchers: Record<string, string> = {
  "demo-nsfas": "Lerato M.",
  "demo-funza": "Naledi P.",
  "demo-eskom": "Thabo N.",
  "demo-standard-bank": "Zanele D.",
  "demo-absa": "Lwazi S.",
  "demo-mtn": "Ayanda M.",
  "demo-sasol-study": "Lerato M.",
  "demo-sasol-work": "Lerato M.",
  "demo-transnet": "Sizwe B.",
  "demo-capitec": "Nomsa L.",
  "demo-shoprite": "Bongani Z.",
  "demo-discovery": "Karabo J.",
  "demo-anglo": "Dumisani Q.",
};

const listingCoverage: Record<string, string> = {
  "demo-nsfas": "Tuition · Accommodation · Books",
  "demo-funza": "Tuition · Accommodation · Meals",
  "demo-eskom": "Tuition · Registration · Accommodation",
  "demo-standard-bank": "Tuition · Accommodation · Books",
  "demo-absa": "Tuition · Books · Laptop",
  "demo-mtn": "Tuition · Books",
  "demo-sasol-study": "Tuition · Registration · Accommodation",
  "demo-sasol-work": "Stipend · Training · Qualification",
  "demo-transnet": "Stipend · Training · Qualification",
  "demo-capitec": "Stipend · Training · Qualification",
  "demo-shoprite": "Stipend · Training · Qualification",
  "demo-discovery": "Stipend · Training · Qualification",
  "demo-anglo": "Stipend · Training · Qualification",
};

/* HTML: saver -> <b>initials</b> only; otherwise favicon, falling back to <b>initials</b> */
function ProviderLogo({ listing, saver }: { listing: Listing; saver: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="logo" aria-hidden="true">
      {saver || failed
        ? <b>{initials(listing.name)}</b>
        : <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(listing.domain)}&sz=128`} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </div>
  );
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "";
}

function daysUntil(deadline: string | null) {
  if (!deadline) return null;
  const date = new Date(`${deadline.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
}

function listingDaysUntil(listing: Listing) {
  return listing.daysUntilClose ?? daysUntil(listing.deadline);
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

function checklistKind(kind: string): SavedChecklist["kind"] {
  if (/bursary|scholarship|fellowship|grant/i.test(kind)) return "bursary";
  if (/learnership|apprenticeship/i.test(kind)) return "learnership";
  if (/internship/i.test(kind)) return "internship";
  if (/job|graduate|trainee/i.test(kind)) return "job";
  return "study";
}

export function DiscoverPage() {
  const router = useRouter();
  const listings = allDemoListings;
  const referenceDate = useReferenceDate();
  const [account, setAccount] = useState<{ name: string; email: string; signedIn: boolean }>({
    name: "",
    email: "",
    signedIn: false,
  });
  const [greeting, setGreeting] = useState(() => timeGreeting(new Date()));
  const [notice, setNotice] = useState("");
  const [kind, setKind] = useState<"Bursary" | "Learnership">("Bursary");
  const [filter, setFilter] = useState("All");
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const saved = useVulaStore((state) => state.saved);
  const progress = useVulaStore((state) => state.prog);
  const applied = useVulaStore((state) => state.done);
  const profile = useVulaStore((state) => state.profile);
  const goals = useVulaStore((state) => state.goals);
  const applicationProfile = useVulaStore((state) => state.ap);
  const setLegacy = useVulaStore((state) => state.setLegacy);
  const addChecklist = useVulaStore((state) => state.addChecklist);
  const checklists = useVulaStore((state) => state.checklists);
  const saver = useVulaStore((state) => state.saver);

  useEffect(() => {
    const updateGreeting = () => setGreeting(timeGreeting(new Date()));
    const interval = window.setInterval(updateGreeting, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const updateAccount = (user: User | null) => {
      const metadataName = user?.user_metadata?.preferred_name ?? user?.user_metadata?.full_name ?? user?.user_metadata?.name;
      const name = typeof metadataName === "string" && metadataName.trim()
        ? metadataName.trim()
        : user?.email?.split("@")[0] ?? "";
      setAccount({ name, email: user?.email ?? "", signedIn: Boolean(user) });
    };
    void client.auth.getSession().then(({ data, error }) => {
      if (error) {
        setNotice(`Could not check your account: ${error.message}`);
        return;
      }
      updateAccount(data.session?.user ?? null);
    }).catch((error: unknown) => {
      setNotice(error instanceof Error ? error.message : "Could not check your account.");
    });
    const subscription = client.auth.onAuthStateChange((_event, session) => {
      updateAccount(session?.user ?? null);
    }).data.subscription;
    return () => subscription.unsubscribe();
  }, []);

  const toggleSaved = (id: string) => {
    const next = saved.includes(id) ? saved.filter((value) => value !== id) : [...saved, id];
    setLegacy({ saved: next });
  };

  const listenListing = (listing: Listing) => {
    if (!("speechSynthesis" in window)) {
      setNotice("Listening is not supported on this device.");
      return;
    }
    const speech = window.speechSynthesis;
    if (speech.speaking) {
      speech.cancel();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      `${listing.title}. From ${listing.name}. ${listing.blurb} Open the opportunity details for the application steps.`,
    );
    utterance.lang = "en-ZA";
    utterance.rate = 0.95;
    speech.speak(utterance);
  };

  const displayListings = useMemo(
    () => listings.map((listing) => listing.daysUntilClose === undefined || !referenceDate
      ? listing
      : { ...listing, deadline: dateAfterDays(referenceDate, listing.daysUntilClose) }),
    [listings, referenceDate],
  );
  const allReferenceListings = useMemo(
    () => displayListings.filter((listing) => listing.kind === "Bursary" || listing.kind === "Learnership"),
    [displayListings],
  );
  const savedAverage = applicationProfile.overallAverage ?? applicationProfile.average ?? "";
  const parsedAverage = typeof savedAverage === "string" && savedAverage.trim() && Number.isFinite(Number(savedAverage))
    ? Math.max(0, Math.min(100, Math.round(Number(savedAverage))))
    : null;
  const average = calculateMarksAverage(profile.marks ?? {}) ?? parsedAverage;
  const preferredFields = [...new Set([applicationProfile.preferredStudyFields, applicationProfile.fieldOfInterest]
    .filter((field): field is string => typeof field === "string")
    .flatMap((fields) => fields.split(",").map((field) => field.trim()).filter(Boolean)))];
  const referenceListings = curateListings(allReferenceListings, {
    marks: profile.marks ?? {},
    average,
    fields: preferredFields,
    goals: goals.goals,
    where: goals.where,
    countries: goals.countries,
  });
  const categories = ["All", ...new Set(referenceListings
    .filter((listing) => listing.kind === kind)
    .map((listing) => listing.kind))];
  const typedListings = referenceListings.filter((listing) => listing.kind === kind);
  const mobileListings = typedListings.filter((listing) => filter === "All" || listing.kind === filter);
  const mobileOrder = new Map(mobileListings.map((listing, index) => [listing.id, index + 1]));
  const filtered = [...mobileListings].sort(
    (left, right) => (listingDaysUntil(left) ?? Number.MAX_SAFE_INTEGER) - (listingDaysUntil(right) ?? Number.MAX_SAFE_INTEGER),
  );
  const closingSoon = referenceListings
    .map((listing) => ({ listing, deadline: deadlineInfo(listing.deadline) }))
    .filter((item) => item.deadline && item.deadline.days <= 14)
    .sort((left, right) => (left.deadline?.days ?? 0) - (right.deadline?.days ?? 0))
    .slice(0, 3);
  const closingWithinWeek = typedListings.filter((listing) => {
    const days = listingDaysUntil(listing);
    return days !== null && days >= 0 && days <= 7;
  }).length;
  const closingSoonCount = referenceListings.filter((listing) => {
    const days = listingDaysUntil(listing);
    return days !== null && days >= 0 && days <= 7;
  }).length;
  const closingThisWeek = filtered.filter((listing) => {
    const days = listingDaysUntil(listing);
    return days !== null && days >= 0 && days <= 7;
  });
  const moreToExplore = filtered.filter((listing) => !closingThisWeek.includes(listing));
  const inProgressListings = Object.entries(progress)
    .filter(([id, step]) => step > 0 && !applied.includes(id))
    .map(([id, step]) => ({
      id,
      title:
        listings.find((listing) => listing.id === id)?.title ??
        checklists.find((checklist) => checklist.id === `listing-${id}`)?.title ??
        "Saved opportunity",
      step,
    }))
    .slice(0, 2);
  const firstName = account.name.trim().split(/\s+/)[0] ?? "";
  const locationPreference = goals.where === "za"
    ? "South Africa"
    : goals.where === "africa"
      ? "Africa"
      : goals.countries.length
        ? goals.countries.join(", ")
        : "Abroad";

  const prepareListing = (listing: Listing) => {
    const checklistId = `listing-${listing.id}`;
    if (!checklists.some((checklist) => checklist.id === checklistId)) {
      const items: SavedChecklist["items"] = [
        { id: `${checklistId}-verify`, label: "Confirm the opportunity details and eligibility on the official provider site", done: false, kind: "step" },
        ...listing.requirements.map((label, index) => ({
          id: `${checklistId}-document-${index}`,
          label,
          done: false,
          kind: "document" as const,
        })),
        { id: `${checklistId}-submit`, label: "Complete and submit the application on the provider’s official site", done: false, kind: "step" },
      ];
      addChecklist({
        id: checklistId,
        title: listing.title,
        kind: checklistKind(listing.kind),
        organization: listing.name,
        deadline: listing.deadline,
        items,
        officialUrl: listing.apply_url ?? listing.source_url ?? undefined,
        createdAt: new Date().toISOString(),
      });
    }
  };

  const guideListing = (listing: Listing) => {
    setLegacy({
      prog: { ...progress, [listing.id]: Math.max(progress[listing.id] ?? 0, 1) },
    });
    prepareListing(listing);
    router.push("/prepare/");
  };

  const shareListing = async (listing: Listing) => {
    const url = `${window.location.origin}/opportunities/${encodeURIComponent(listing.id)}/`;
    try {
      if (navigator.share) {
        await navigator.share({ title: listing.title, text: `View ${listing.title} on Lwazi`, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setNotice("Opportunity link copied.");
      } else {
        setNotice("Sharing is not available on this device.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice(error instanceof Error ? `Could not share this opportunity: ${error.message}` : "Could not share this opportunity.");
    }
  };

  const selectKind = (next: "Bursary" | "Learnership") => { setKind(next); setFilter("All"); };
  const selectedBatchListings = displayListings.filter((listing) =>
    selectedBatchIds.includes(listing.id) && Boolean(listing.apply_url));
  const toggleBatchListing = (listing: Listing) => {
    if (!listing.apply_url) {
      setNotice("This listing has no application destination and cannot be included in Batch Apply.");
      return;
    }
    const result = toggleBatchSelection(selectedBatchIds, listing.id);
    setSelectedBatchIds(result.selectedIds);
    if (result.limitReached) setNotice(`Select up to ${MAX_APPLY_BATCH} listings per batch.`);
    else setNotice("");
  };
  const startBatchApply = () => {
    if (!selectedBatchListings.length) return;
    const nextProgress = { ...progress };
    for (const listing of selectedBatchListings) {
      nextProgress[listing.id] = Math.max(nextProgress[listing.id] ?? 0, 1);
      prepareListing(listing);
    }
    setLegacy({ prog: nextProgress });
    window.dispatchEvent(new CustomEvent("lwazi-apply-batch", {
      detail: {
        items: selectedBatchListings.map((listing) => ({
          url: listing.id.startsWith("demo-") && listing.apply_url === "/mock-funder"
            ? `${listing.apply_url}?listingId=${encodeURIComponent(listing.id)}&backgroundDemo=1`
            : listing.apply_url,
          title: listing.title,
          organization: listing.name,
          ...(listing.id.startsWith("demo-") && listing.apply_url === "/mock-funder" ? { recipeId: "mock" } : {}),
        })),
      },
    }));
    setSelectedBatchIds([]);
  };

  const renderCard = (listing: Listing, index: number, featured = false) => {
    const deadline = deadlineInfo(listing.deadline);
    const isSaved = saved.includes(listing.id);
    const detailHref = `/opportunities/${encodeURIComponent(listing.id)}/`;
    const cover = getListingCover(listing, index);
    return (
      <article
        className={`card${featured ? " feat" : ""}`}
        key={listing.id}
        style={{ order: mobileOrder.get(listing.id) ?? 1 }}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a, button")) return;
          router.push(detailHref);
        }}
      >
        <div className="media">
          {/* HTML: cover has no inline background (the CSS supplies the pattern); saver = 56px, no image */}
          <div className="cover" style={saver ? { height: 56 } : undefined}>
            {!saver && <img loading="lazy" referrerPolicy="no-referrer" src={cover} alt="" />}
            <div className="ver">{listing.id.startsWith("demo") || /^(demo|localhost|127\.0\.0\.1)/i.test(listing.domain)
              ? "Demo listing"
              : listing.source_url ? <><CheckCircleIcon /> Source listed</> : "Source not linked"}</div>
          </div>
          <div className={`cal${deadline && deadline.days >= 30 ? " ok" : ""}${deadline && deadline.days <= 7 ? " hot" : ""}`} aria-label={deadline ? `Closes ${deadline.day} ${deadline.month}, ${deadline.days} days left` : "Closing date not listed"}>
            <i aria-hidden="true" />
            <b>{deadline?.day ?? "TBC"}</b>
            <em>{deadline?.month ?? "DATE TBC"}</em>
            <small>{deadline ? (deadline.days === 0 ? "Closes today" : `${deadline.days} days left`) : "Date not listed"}</small>
          </div>
          <ProviderLogo listing={listing} saver={saver} />
          <button
            className={`listing-select${selectedBatchIds.includes(listing.id) ? " on" : ""}`}
            type="button"
            disabled={!listing.apply_url}
            aria-pressed={selectedBatchIds.includes(listing.id)}
            aria-label={`${selectedBatchIds.includes(listing.id) ? "Remove" : "Select"} ${listing.title} for batch Apply`}
            title={selectedBatchIds.includes(listing.id) ? "Remove from batch Apply" : "Select for batch Apply"}
            onClick={() => toggleBatchListing(listing)}
          >
            <Check size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="body">
          <div className="nm">
            <b>{listing.name}</b>
            <small>Found by {listingResearchers[listing.id] ?? "Lwazi youth researcher"}, youth researcher</small>
            <button className="ls" type="button" aria-label={`Listen to ${listing.title}`} onClick={() => listenListing(listing)}><SpeakerIcon /></button>
          </div>
          <h2><Link className="tl" href={detailHref}>{listing.title}</Link></h2>
          <p>{listing.blurb} <Link href={detailHref}>Read more</Link></p>
          <div className="chips"><span><PinIcon /> {listingLocationLabel(listing)}</span><span><BagIcon /> {listing.kind}</span></div>
          {listingCoverage[listing.id] && <p className="cvc"><b>{listing.kind === "Learnership" ? "You get:" : "Covers:"}</b> {listingCoverage[listing.id]}</p>}
        </div>
        <div className="acts">
          <button className="g" type="button" onClick={() => guideListing(listing)}><DoorIcon /> Guide me</button>
          <button className={`sv${isSaved ? " on" : ""}`} type="button" aria-pressed={isSaved} onClick={() => toggleSaved(listing.id)}><SaveIcon /> {isSaved ? "Saved" : "Save"}</button>
          <button type="button" onClick={() => void shareListing(listing)}><ShareIcon /> Share</button>
        </div>
      </article>
    );
  };

  const featuredAt = (index: number, length: number) => index === 0 || (index === length - 1 && index % 2 === 1);

  return (
    <div className="discover-app">
      <header className="app-header">
        <Link href="/" className="app-brand" aria-label="Lwazi home"><Logo /></Link>
        <Link className="header-check" href="/check/" aria-label="Safety check"><ShieldIcon size={20} /></Link>
        <Link className="header-language" href="/settings/#language" aria-label="Language settings">EN<DownIcon /></Link>
      </header>

      <div className="desktop-frame">
        <aside className="desktop-left">
          {account.signedIn ? (
            <div className="lr-user">
              <span className="lr-av">{initials(account.name || account.email)}</span>
              <div><b>{account.name}</b><small>Welcome back</small></div>
            </div>
          ) : (
            <Link className="lr-user lr-signin" href="/settings/#account" aria-label="Sign in or create a Lwazi account">
              <span className="lr-av"><MeIcon size={22} /></span>
              <div><b>Sign in</b><small>Sign in or create account</small></div>
              <ChevIcon size={16} />
            </Link>
          )}
          {/* div, not <nav>: a <nav> element is styled as the bottom tab bar */}
          <div className="lr-nav" role="navigation" aria-label="Main">
            <Link className="lr-link on" href="/"><span className="lr-ic"><HomeIcon /></span><span className="lr-t">Discover</span></Link>
            <Link className="lr-link" href="/prepare/"><span className="lr-ic"><ListIcon /></span><span className="lr-t">My applications</span>{inProgressListings.length > 0 && <em className="lr-b">{inProgressListings.length}</em>}</Link>
            <Link className="lr-link" href="/settings/"><span className="lr-ic"><MeIcon /></span><span className="lr-t">My profile</span></Link>
            <Link className="lr-link" href="/check/"><span className="lr-ic"><ShieldIcon /></span><span className="lr-t">Safety checker</span></Link>
          </div>
          <div className="lr-h">Browse</div>
          <div className="lr-types">
            <button type="button" className={`lr-type${kind === "Bursary" ? " on" : ""}`} onClick={() => selectKind("Bursary")}><i /><span>Bursaries</span><em>{referenceListings.filter((listing) => listing.kind === "Bursary").length}</em></button>
            <button type="button" className={`lr-type${kind === "Learnership" ? " on" : ""}`} onClick={() => selectKind("Learnership")}><i /><span>Learnerships</span><em>{referenceListings.filter((listing) => listing.kind === "Learnership").length}</em></button>
          </div>
          <div className="lr-foot">
            <div className="lr-row">
              <span className="lr-ic sm"><BarsIcon /></span><span className="lr-t">Data saver</span>
              <button className={`tg${saver ? " on" : ""}`} type="button" aria-label="Data saver" aria-pressed={saver} onClick={() => setLegacy({ saver: !saver })} />
            </div>
            <div className="lr-trust"><ShieldIcon /><p>Always verify details on the official provider site.</p></div>
          </div>
        </aside>

        <div className="desktop-center">
          <main className="dhome">
            <div className="pad">
              <h1>{greeting}{firstName ? `, ${firstName}` : ""}</h1>
              <p className="hero-sub">Verified bursaries and learnerships for South African youth, checked before you apply.</p>
              <div className="hero-stats">
                <div><b>{typedListings.length}</b><span>Open now</span></div>
                <div><b>{closingWithinWeek}</b><span>Closing this week</span></div>
              </div>
              <div className="soon"><ClockIcon /> Closing soon: {closingSoonCount}</div>
              {/* wrapper keeps the HTML's `main:has(>.pad>.seg)` grid rules (HTML mobile markup) from matching this page */}
              <div className="mobile-seg">
                <div className="seg" aria-label="Opportunity type">
                  <button type="button" className={kind === "Bursary" ? "on" : ""} aria-pressed={kind === "Bursary"} onClick={() => selectKind("Bursary")}>Bursaries</button>
                  <button type="button" className={kind === "Learnership" ? "on" : ""} aria-pressed={kind === "Learnership"} onClick={() => selectKind("Learnership")}>Learnerships</button>
                </div>
              </div>
              <Link className="chk" href="/check/"><CamIcon /><span>Paste a link or add a poster to check</span><ShieldIcon /></Link>
            </div>

            <div className="dbar">
              <div className="seg">
                <button type="button" className={kind === "Bursary" ? "on" : ""} aria-pressed={kind === "Bursary"} onClick={() => selectKind("Bursary")}>Bursaries</button>
                <button type="button" className={kind === "Learnership" ? "on" : ""} aria-pressed={kind === "Learnership"} onClick={() => selectKind("Learnership")}>Learnerships</button>
              </div>
              <div className="dchips" aria-label="Filter opportunities">
                {categories.map((category) => <button key={category} type="button" className={filter === category ? "on" : ""} aria-pressed={filter === category} onClick={() => setFilter(category)}>{category}</button>)}
              </div>
              <Link className="dcheck" href="/check/" aria-label="Check a link" title="Check a link"><ShieldIcon /><span>Check a link</span></Link>
            </div>

            <section className="curation-summary" aria-label="How listings are curated">
              <div className="curation-summary-top">
                <strong>Curated for you</strong>
                <span>{referenceListings.length} matching demo {referenceListings.length === 1 ? "listing" : "listings"}</span>
              </div>
              <p>
                {preferredFields.length ? `Fields: ${preferredFields.join(", ")}` : "Choose fields of interest"}
                {" · "}{locationPreference}
                {goals.goals.length ? ` · ${goals.goals.join(", ")}` : ""}
                {average !== null ? ` · Average ${average}%` : " · Add marks to check sample eligibility"}
              </p>
              <small>Listings are filtered by marks first, then fields of interest, goals, and location.</small>
              <div><Link href="/profile/personal-information/#academic">Update marks and fields</Link><Link href="/settings/">Update goals and location</Link></div>
            </section>

            {filter !== "All" && <div className="dflt"><span>Showing <b>{filter}</b>: {filtered.length} of {typedListings.length}</span><button type="button" onClick={() => setFilter("All")}>Show all</button></div>}
            {notice && <div className="message" role="status">{notice}</div>}
            {selectedBatchIds.length > 0 && (
              <div className="batch-apply-bar" role="region" aria-label="Batch application selection">
                <div>
                  <strong>{selectedBatchIds.length} of {MAX_APPLY_BATCH} selected</strong>
                  <span>Lwazi will fill one at a time. Review each and submit it yourself.</span>
                </div>
                <button className="batch-clear" type="button" onClick={() => setSelectedBatchIds([])}>Clear</button>
                <button className="batch-start" type="button" onClick={startBatchApply}>Apply to selected</button>
              </div>
            )}
            {filtered.length === 0 && (
              <div className="emp">
                <div className="ic"><DoorIcon size={32} /></div>
                <h3>No demo listings match these preferences</h3>
                <p>{average === null
                  ? "Add your subject marks or overall average first. Listings are shown only when the sample academic requirements can be checked."
                  : "No sample listings match your marks, fields of interest, goals, and location together. Your selected field and goals may not overlap; adjust either preference to see compatible options."}</p>
                <div className="row wrap"><Link className="btn" href="/profile/personal-information/#academic">Update study interests</Link><Link className="button button-secondary" href="/settings/">Update goals</Link></div>
              </div>
            )}
            {closingThisWeek.length > 0 && (
              <>
                <div className="dsec"><h3>Closing this week</h3><span className="dcount">{closingThisWeek.length}</span><small>Apply soon so you do not miss out</small></div>
                <div className="dgrid">{closingThisWeek.map((listing, index) => renderCard(listing, index, featuredAt(index, closingThisWeek.length)))}</div>
              </>
            )}
            {moreToExplore.length > 0 && (
              <>
                <div className="dsec"><h3>{closingThisWeek.length ? "More to explore" : "All opportunities"}</h3><span className="dcount">{moreToExplore.length}</span><small>Sorted by closing date</small></div>
                <div className="dgrid">{moreToExplore.map((listing, index) => renderCard(listing, index, featuredAt(index, moreToExplore.length)))}</div>
              </>
            )}
            <div className="fine"><span className="sh"><ShieldIcon /></span><span>You apply on the official site.<br />Lwazi helps you prepare.</span></div>
          </main>
        </div>

        <aside className="desktop-right">
          <section className="right-panel">
            <div className="right-heading"><b>Closing soon</b><span>Next 14 days</span></div>
            {closingSoon.length ? closingSoon.map(({ listing, deadline }) => (
              <Link className="closing-item" href={`/opportunities/${encodeURIComponent(listing.id)}/`} key={listing.id}>
                <span className="closing-date"><b>{deadline?.day}</b><small>{deadline?.month}</small></span>
                <span className="closing-info"><b>{listing.title}</b><small>{deadline?.days} days left · {listing.name}</small></span>
              </Link>
            )) : <p className="right-muted">No urgent deadlines right now.</p>}
            <Link className="right-more" href="/">Explore all opportunities →</Link>
          </section>
          <section className="right-panel">
            <div className="right-heading"><b>Your progress</b><span>{saved.length} saved</span></div>
            {inProgressListings.length ? inProgressListings.map(({ id, title, step }) => (
              <Link className="prog-item" href="/prepare/" key={id}>
                <b>{title}</b>
                <span className="pbar">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= step ? "f" : ""} />)}</span>
                <small>Step {Math.min(step, 5)} of 5</small>
              </Link>
            )) : checklists.length ? checklists.slice(0, 2).map((checklist) => {
              const complete = checklist.items.filter((item) => item.done).length;
              const filledSteps = checklist.items.length ? Math.round((complete / checklist.items.length) * 5) : 0;
              return (
                <Link className="prog-item" href="/prepare/" key={checklist.id}>
                  <b>{checklist.title}</b>
                  <span className="pbar">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= filledSteps ? "f" : ""} />)}</span>
                  <small>{complete} of {checklist.items.length} steps ready</small>
                </Link>
              );
            }) : <p className="right-muted">Nothing started yet. Tap Guide me on any opportunity and it will show up here.</p>}
            <Link className="right-more" href="/prepare/">Open my applications →</Link>
          </section>
          <section className="right-panel trust-panel">
            <div className="trust-icon"><ShieldIcon /></div>
            <b>Stay safe while applying</b>
            <p>Never pay a fee to access an opportunity. Check the provider’s official website before sharing personal details.</p>
            <Link href="/check/">Check an opportunity</Link>
          </section>
          <div className="right-foot">Lwazi · Opportunities with confidence</div>
        </aside>
      </div>

      <nav className="tab-bar" aria-label="Main navigation">
        <Link href="/" className="tab-link tab-active" aria-current="page"><HomeIcon />Home</Link>
        <Link href="/prepare/" className="tab-link"><ListIcon />Applications</Link>
        <Link href="/settings/" className="tab-link"><MeIcon />Me</Link>
      </nav>
    </div>
  );
}