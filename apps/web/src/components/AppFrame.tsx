"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { PropsWithChildren } from "react";
import { ArrowLeft, ArrowUpRight, BellRing, Compass } from "lucide-react";
import { ClientProviders } from "./ClientProviders";
import { Logo } from "./Logo";
import { TabBar } from "./TabBar";
import { useVulaStore } from "@/lib/store";
import { getSupabaseClient } from "@/lib/supabase";
import { useApply } from "@/hooks/useApply";
import { ApplyAssistant } from "./ApplyAssistant";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { normalizeApplyTarget } from "@/lib/apply/request";
import { MAX_APPLY_BATCH, type ApplyBatchRun, type ApplyBatchTarget } from "@/lib/apply/batch";
import { allDemoListings } from "@/lib/opportunities";
import { dateAfterDays } from "@/lib/dates";
import { useReferenceDate } from "@/lib/use-reference-date";
import { BarsIcon, ChevIcon, DownIcon, HomeIcon, ListIcon, MeIcon, ShieldIcon } from "./LwaziIcons";

const consoleRoutes = ["/radar", "/org"];
const standaloneRoutes = ["/verify", "/mock-funder"];
const demoListingsById = new Map(allDemoListings.map((listing) => [listing.id, listing]));

function deadlineDetails(deadline: string) {
  const date = new Date(`${deadline.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return {
    day: date.toLocaleDateString("en-ZA", { day: "numeric" }),
    month: date.toLocaleDateString("en-ZA", { month: "short" }).toUpperCase(),
    days: Math.ceil((date.getTime() - today.getTime()) / 86_400_000),
  };
}

function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function isApplyBatchTarget(value: unknown): value is ApplyBatchTarget {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.url === "string" && typeof record.title === "string" &&
    typeof record.organization === "string" &&
    (record.recipeId === undefined || typeof record.recipeId === "string");
}

function ApplySessionLauncher({ activeCount, open, unreadCount, onOpen }: {
  activeCount: number;
  open: boolean;
  unreadCount: number;
  onOpen: () => void;
}) {
  return (
    <button
      className="apply-attention"
      type="button"
      onClick={onOpen}
      aria-label="Open Lwazi application statuses and notifications"
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      <BellRing size={17} aria-hidden="true" />
      <span>Lwazi activity</span>
      <span className="apply-attention-count">{activeCount ? `${activeCount} active` : "Updates"}</span>
      {unreadCount > 0 && <span className="apply-attention-badge" aria-label={`${unreadCount} unread application notifications`}>{unreadCount > 9 ? "9+" : unreadCount}</span>}
    </button>
  );
}

export function AppFrame({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const checklists = useVulaStore((state) => state.checklists);
  const savedApplications = useVulaStore((state) => state.saved);
  const applicationProgress = useVulaStore((state) => state.prog);
  const appliedApplications = useVulaStore((state) => state.done);
  const saver = useVulaStore((state) => state.saver);
  const setLegacy = useVulaStore((state) => state.setLegacy);
  const ap = useVulaStore((state) => state.ap);
  const referenceDate = useReferenceDate();
  const apply = useApply();
  const startApply = apply.start;
  const setApplyOpen = apply.setOpen;
  const releaseForNextApplication = apply.releaseForNextApplication;
  const cancelApplication = apply.cancel;
  const [mobileUrl, setMobileUrl] = useState("");
  const [manualHandoffUrl, setManualHandoffUrl] = useState("");
  const [handoffError, setHandoffError] = useState("");
  const [applyBatch, setApplyBatch] = useState<ApplyBatchRun | null>(null);
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ url?: string; recipeId?: string }>).detail;
      if (!detail?.url) return;
      const target = normalizeApplyTarget(detail.url, window.location.origin, detail.recipeId);
      if (!target) {
        setHandoffError("This application link is invalid or unsupported.");
        return;
      }
      const isDemoTarget = target.recipeId === "mock" && new URL(target.url).pathname === "/mock-funder";
      setHandoffError("");
      try {
        const openedTab = window.open(target.url, "_blank");
        if (!openedTab) {
          setMobileUrl(target.url);
          return;
        }
        openedTab.opener = null;
        if (!isDemoTarget) setManualHandoffUrl(target.url);
      } catch {
        setMobileUrl(target.url);
      }
    };
    window.addEventListener("lwazi-apply", handler);
    return () => window.removeEventListener("lwazi-apply", handler);
  }, []);
  const runBatchItem = useCallback(async (items: ApplyBatchTarget[], index: number) => {
    const item = items[index];
    if (!item) return;
    const quietDemoBatch = items.length > 1 && items.every((batchItem) =>
      batchItem.recipeId === "mock" && batchItem.url.includes("/mock-funder"),
    );
    setApplyBatch({ items, index, status: "starting" });
    setApplyOpen(!quietDemoBatch);
    const result = await startApply(item.url, item.recipeId, item, { quiet: quietDemoBatch });
    if ("mobile" in result) {
      setMobileUrl(result.url);
      setApplyOpen(true);
      setApplyBatch({
        items,
        index,
        status: "stopped",
        message: "Batch Apply needs the desktop automation browser; no application was started.",
      });
    } else if ("error" in result) {
      setApplyOpen(true);
      setApplyBatch({ items, index, status: "stopped", message: result.error });
    } else {
      setApplyOpen(!quietDemoBatch);
      setApplyBatch({ items, index, status: "running", currentJobId: result.jobId });
    }
  }, [setApplyOpen, startApply]);
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ items?: unknown }>).detail;
      if (!Array.isArray(detail?.items) || detail.items.length === 0 ||
          detail.items.length > MAX_APPLY_BATCH || !detail.items.every(isApplyBatchTarget)) {
        setApplyBatch({
          items: [],
          index: 0,
          status: "stopped",
          message: `Choose between 1 and ${MAX_APPLY_BATCH} valid listings.`,
        });
        setApplyOpen(true);
        return;
      }
      void runBatchItem(detail.items, 0);
    };
    window.addEventListener("lwazi-apply-batch", handler);
    return () => window.removeEventListener("lwazi-apply-batch", handler);
  }, [setApplyOpen, runBatchItem]);
  const visibleBatch = useMemo(() => {
    const batchJob = apply.job;
    if (applyBatch?.status === "running" && batchJob &&
        applyBatch.currentJobId === batchJob.id &&
        ["ready", "needs_you", "error", "cancelled"].includes(batchJob.status)) {
      return { ...applyBatch, status: "review" as const };
    }
    return applyBatch;
  }, [apply.job, applyBatch]);
  const advancingBackgroundBatch = useRef(false);
  const continueBatch = useCallback(async () => {
    const current = visibleBatch;
    if (!current || current.status !== "review") return;
    const finishedJobId = current.currentJobId ?? current.lastJobId;
    if (finishedJobId) {
      try {
        await releaseForNextApplication(finishedJobId);
      } catch (error) {
        setApplyBatch({
          ...current,
          status: "stopped",
          message: error instanceof Error ? error.message : "Could not close the reviewed browser session.",
        });
        setApplyOpen(true);
        return;
      }
    }
    const nextIndex = current.index + 1;
    if (nextIndex >= current.items.length) {
      setApplyBatch({
        ...current,
        status: "complete",
        currentJobId: undefined,
        lastJobId: finishedJobId,
        message: "All selected applications were filled and reviewed. None were submitted by Lwazi.",
      });
      setApplyOpen(true);
      return;
    }
    void runBatchItem(current.items, nextIndex);
  }, [releaseForNextApplication, runBatchItem, setApplyOpen, visibleBatch]);
  useEffect(() => {
    const quietDemoBatch = visibleBatch?.items.length && visibleBatch.items.length > 1
      ? visibleBatch.items.every((item) => item.recipeId === "mock" && item.url.includes("/mock-funder"))
      : false;
    if (!quietDemoBatch || visibleBatch?.status !== "review" || apply.job?.status !== "ready" ||
        advancingBackgroundBatch.current) return;
    advancingBackgroundBatch.current = true;
    void continueBatch().finally(() => { advancingBackgroundBatch.current = false; });
  }, [apply.job?.status, continueBatch, visibleBatch]);
  const language = useVulaStore((state) => state.settings.language);
  const [account, setAccount] = useState({ name: "", email: "", signedIn: false });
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
      if (!error) updateAccount(data.session?.user ?? null);
    });
    const subscription = client.auth.onAuthStateChange((_event, session) => {
      updateAccount(session?.user ?? null);
    }).data.subscription;
    return () => subscription.unsubscribe();
  }, []);

  const isConsole = consoleRoutes.some((route) => pathname.startsWith(route));
  const isStandalone = standaloneRoutes.some((route) => pathname.startsWith(route));
  const pageTitle = pathname.startsWith("/check/") ? "Safety check"
    : pathname.startsWith("/checks/") ? "My checks"
      : pathname.startsWith("/prepare/") || pathname.startsWith("/settings/") ? ""
        : pathname.startsWith("/profile/") ? "Personal information"
          : pathname.startsWith("/opportunities/") ? "Details"
            : pathname.startsWith("/study/") ? "Study options"
              : pathname.startsWith("/business/") ? "Business"
                : pathname.startsWith("/journey/") ? "My journey"
                  : pathname.startsWith("/about/") ? "About Lwazi"
                    : pathname.startsWith("/verify/") ? "Verification"
                      : pathname.startsWith("/radar/") ? "Community Radar"
                        : pathname.startsWith("/org/") ? "Issuer console"
                          : "";

  const applicationProgressItems = Object.entries(applicationProgress)
    .filter(([id, step]) => step > 0 && !appliedApplications.includes(id))
    .map(([id, step]) => ({
      id,
      title:
        demoListingsById.get(id)?.title ??
        checklists.find((checklist) => checklist.id === `listing-${id}`)?.title ??
        "Saved opportunity",
      step: Math.min(5, step),
    }));

  // Same closing-soon logic as Discover (demo listings use daysUntilClose + reference date)
  const closingSoon = useMemo(() => {
    const fromListings = allDemoListings
      .filter((listing) => listing.kind === "Bursary" || listing.kind === "Learnership")
      .map((listing) => {
        const deadline = listing.daysUntilClose !== undefined && referenceDate
          ? dateAfterDays(referenceDate, listing.daysUntilClose)
          : listing.deadline;
        return {
          key: listing.id,
          href: `/opportunities/${encodeURIComponent(listing.id)}/`,
          title: listing.title,
          sub: listing.name,
          info: deadline ? deadlineDetails(deadline) : null,
        };
      });
    const fromChecklists = checklists.map((checklist) => ({
      key: `checklist-${checklist.id}`,
      href: "/prepare/",
      title: checklist.title,
      sub: checklist.organization,
      info: checklist.deadline ? deadlineDetails(checklist.deadline) : null,
    }));
    const seenTitles = new Set<string>();
    return [...fromListings, ...fromChecklists]
      .filter((item) => item.info && item.info.days >= 0 && item.info.days <= 14)
      .sort((left, right) => (left.info?.days ?? 0) - (right.info?.days ?? 0))
      .filter((item) => {
        if (seenTitles.has(item.title)) return false;
        seenTitles.add(item.title);
        return true;
      })
      .slice(0, 3);
  }, [checklists, referenceDate]);

  const navItems = [
    { href: "/", label: "Discover", icon: HomeIcon, active: pathname === "/" },
    { href: "/prepare/", label: "My applications", icon: ListIcon, active: pathname.startsWith("/prepare") || pathname.startsWith("/journey") },
    { href: "/settings/", label: "My profile", icon: MeIcon, active: pathname.startsWith("/settings") || pathname.startsWith("/profile") },
    { href: "/check/", label: "Safety checker", icon: ShieldIcon, active: pathname.startsWith("/check") },
  ];

  const applyOverlays = (
    <>
      {apply.open && (
        <ApplyAssistant
          job={apply.job}
          applications={apply.applicationJobs}
          notifications={apply.unreadNotifications}
          activityError={apply.activityError}
          notificationError={apply.notificationError}
          onAcknowledge={apply.acknowledgeNotification}
          onClose={() => setApplyOpen(false)}
          onCancel={(id) => void cancelApplication(id)}
          batch={visibleBatch}
          onContinueBatch={() => void continueBatch()}
          onStopBatch={() => {
            if (visibleBatch?.currentJobId && visibleBatch.status === "running") {
              void cancelApplication(visibleBatch.currentJobId);
            }
            setApplyBatch((current) => current ? {
              ...current,
              status: "stopped",
              message: "Batch stopped. The current application was not submitted.",
            } : current);
          }}
        />
      )}
      {!pathname.startsWith("/mock-funder") && (
        <ApplySessionLauncher
          activeCount={apply.applicationJobs.length}
          open={apply.open}
          unreadCount={apply.unreadNotifications.length}
          onOpen={() => apply.setOpen(true)}
        />
      )}
      {!apply.open && apply.notificationError && (
        <div className="apply-notification-error" role="status">{apply.notificationError}</div>
      )}
      {handoffError && <div className="apply-notification-error" role="alert">{handoffError}</div>}
      {manualHandoffUrl && (
        <div className="apply-handoff-notice" role="status">
          <span>The official page opened in a new tab in this browser. Complete and submit it there; Lwazi will not autofill it.</span>
          <div className="apply-handoff-actions">
            <a href={manualHandoffUrl} target="_blank" rel="noopener noreferrer">Open again</a>
            <button className="lnk" type="button" onClick={() => setManualHandoffUrl("")}>Dismiss</button>
          </div>
        </div>
      )}
      {mobileUrl && (
        <div className="apply-overlay" role="dialog" aria-modal="true" aria-label="Assisted apply">
          <div className="apply-sheet">
            <div className="apply-sheet-head"><b>{mobileUrl.includes("/mock-funder") ? "Open demo application" : "Open official application"}</b><button className="lnk" type="button" onClick={() => setMobileUrl("")}>Close</button></div>
            <p>{mobileUrl.includes("/mock-funder")
              ? "Your browser blocked a new tab. Open the interactive Lwazi demo form below. It does not contact the provider."
              : "Your browser blocked the new tab. Open the official page below in this browser session. Lwazi will not autofill or submit the form."}</p>
            <Link className="button button-secondary button-block" href="/profile/personal-information/">Personal Information &amp; Documents</Link>
            <a className="button button-block" href={mobileUrl} target="_blank" rel="noopener noreferrer">{mobileUrl.includes("/mock-funder") ? "Open demo form" : "Open official page"}</a>
            {!mobileUrl.includes("/mock-funder") && Object.entries(ap).filter(([, value]) => typeof value === "string" && value).map(([key, value]) => (
              <button className="lnk" type="button" key={key} onClick={() => void navigator.clipboard?.writeText(String(value))}>{key}: {String(value)}</button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  if (pathname === "/") {
    return (
      <ClientProviders>
        {children}
        {applyOverlays}
      </ClientProviders>
    );
  }

  return (
    <ClientProviders>
      <div className={isConsole ? "console-layout" : "citizen-layout"}>
        <div className={isConsole ? "console-main" : isStandalone ? "standalone-main" : "citizen-main"}>
          {!isConsole && !isStandalone && (
            <header className={`app-header${pathname !== "/" ? " app-header-subpage" : ""}${pageTitle ? " app-header-titled" : ""}`}>
              <Link href="/" className="app-brand" aria-label="Lwazi home"><Logo /></Link>
              {pathname !== "/" && (
                <Link href="/" className="header-back" aria-label="Back to Discover"><ArrowLeft size={20} aria-hidden="true" /></Link>
              )}
              {pageTitle && <span className="header-title">{pageTitle}</span>}
              <Link className="header-check" href="/check/" aria-label="Safety check"><ShieldIcon size={20} /></Link>
              <Link className="header-language" href="/settings/#language" aria-label="Language settings">{language.toUpperCase()}<DownIcon /></Link>
            </header>
          )}
          {isConsole && (
            <header className="console-header">
              <Link href="/" className="brand-lockup"><Logo /></Link>
              <Link className="console-back" href="/">Citizen app <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </header>
          )}
          {isConsole ? (
            <main className="console-content">{children}</main>
          ) : isStandalone ? (
            <main className={`standalone-content${pathname.startsWith("/mock-funder") ? " mock-full-width-content" : ""}`}>{children}</main>
          ) : (
            <div className="desktop-frame">
              <aside className="desktop-left">
                {account.signedIn ? (
                  <Link className="lr-user lr-signin" href="/settings/#account" aria-label={`Account for ${account.name}`}>
                    <span className="lr-av">{initialsOf(account.name || account.email)}</span>
                    <div><b>{account.name}</b><small>Welcome back</small></div>
                  </Link>
                ) : (
                  <Link className="lr-user lr-signin" href="/settings/#account" aria-label="Sign in or create a Lwazi account">
                    <span className="lr-av"><MeIcon size={22} /></span>
                    <div><b>Sign in</b><small>Sign in or create account</small></div>
                    <ChevIcon size={16} />
                  </Link>
                )}
                {/* div, not <nav>: a <nav> element is styled as the bottom tab bar */}
                <div className="lr-nav" role="navigation" aria-label="Main">
                  {navItems.map(({ href, label, icon: Icon, active }) => (
                    <Link className={`lr-link${active ? " on" : ""}`} href={href} key={href} aria-current={active ? "page" : undefined}>
                      <span className="lr-ic"><Icon /></span>
                      <span className="lr-t">{label}</span>
                      {href === "/prepare/" && applicationProgressItems.length > 0 && <em className="lr-b">{applicationProgressItems.length}</em>}
                    </Link>
                  ))}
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
                <main className="citizen-content">{children}</main>
              </div>
              <aside className="desktop-right">
                <section className="right-panel">
                  <div className="right-heading"><b>Closing soon</b><span>Next 14 days</span></div>
                  {closingSoon.length ? closingSoon.map((item) => (
                    <Link className="closing-item" href={item.href} key={item.key}>
                      <span className="closing-date"><b>{item.info?.day}</b><small>{item.info?.month}</small></span>
                      <span className="closing-info"><b>{item.title}</b><small>{item.info?.days === 0 ? "Closes today" : `${item.info?.days} days left`} · {item.sub}</small></span>
                    </Link>
                  )) : <p className="right-muted">No urgent deadlines right now.</p>}
                  <Link className="right-more" href="/">Explore all opportunities →</Link>
                </section>
                <section className="right-panel">
                  <div className="right-heading"><b>Your progress</b><span>{savedApplications.length} saved</span></div>
                  {applicationProgressItems.length ? applicationProgressItems.slice(0, 2).map(({ id, title, step }) => (
                    <Link className="prog-item" href="/prepare/" key={id}>
                      <b>{title}</b>
                      <span className="pbar" aria-hidden="true">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= step ? "f" : ""} />)}</span>
                      <small>Step {step} of 5</small>
                    </Link>
                  )) : checklists.length ? checklists.slice(0, 2).map((checklist) => {
                    const complete = checklist.items.filter((item) => item.done).length;
                    const filledSteps = checklist.items.length ? Math.round((complete / checklist.items.length) * 5) : 0;
                    return (
                      <Link className="prog-item" href="/prepare/" key={checklist.id}>
                        <b>{checklist.title}</b>
                        <span className="pbar" aria-hidden="true">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= filledSteps ? "f" : ""} />)}</span>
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
          )}
          {!isConsole && !isStandalone && <TabBar />}
          {!isConsole && !isStandalone && (
            <footer className="app-footer">
              <Link href="/about/">Responsible AI <Compass size={14} aria-hidden="true" /></Link>
              <span>Lwazi helps you prepare. You apply on the official page.</span>
            </footer>
          )}
          {applyOverlays}
        </div>
      </div>
    </ClientProviders>
  );
}