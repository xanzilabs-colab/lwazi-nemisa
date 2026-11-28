"use client";

import Link from "next/link";
import { ArrowRight, BookOpenCheck, CircleCheck, FileCheck2, ShieldCheck } from "lucide-react";
import { useVulaStore } from "@/lib/store";
import { VerdictBadge } from "@/components/VerdictBadge";
import type { SavedChecklist } from "@/lib/types";

const stages = [
  { title: "Verify", icon: ShieldCheck },
  { title: "Discover", icon: BookOpenCheck },
  { title: "Prepare", icon: FileCheck2 },
  { title: "Apply", icon: CircleCheck },
];

const referenceExamples: Omit<SavedChecklist, "id" | "createdAt">[] = [
  {
    title: "Retail Learnership 2027",
    kind: "learnership",
    organization: "Example Retail Academy (fictional)",
    deadline: null,
    verdict: "verified",
    items: [
      { id: "retail-check", label: "Check the poster with Lwazi", done: true, kind: "step" },
      { id: "retail-eligibility", label: "Confirm you meet the age and matric rule", done: true, kind: "step" },
      { id: "retail-id", label: "Certified ID copy", done: true, kind: "document" },
      { id: "retail-results", label: "Matric certificate or latest report", done: false, kind: "document" },
      { id: "retail-cv", label: "CV", done: false, kind: "document" },
      { id: "retail-address", label: "Proof of residence", done: false, kind: "document" },
      { id: "retail-apply", label: "Apply on the official page", done: false, kind: "step" },
      { id: "retail-confirmation", label: "Save your confirmation message", done: false, kind: "step" },
    ],
  },
  {
    title: "BSc Information Technology",
    kind: "study",
    organization: "Highveld University (fictional)",
    deadline: null,
    items: [
      { id: "it-aps", label: "Check APS and subject requirements", done: true, kind: "step" },
      { id: "it-backup", label: "Pick a backup option: Diploma in ICT", done: false, kind: "step" },
      { id: "it-results", label: "Latest school report", done: true, kind: "document" },
      { id: "it-id", label: "Certified ID copy", done: true, kind: "document" },
      { id: "it-income", label: "Proof of household income", done: false, kind: "document" },
      { id: "it-apply", label: "Apply to the university online", done: false, kind: "step" },
      { id: "it-nsfas", label: "Apply for NSFAS online (free)", done: false, kind: "step" },
      { id: "it-track", label: "Track both applications", done: false, kind: "step" },
    ],
  },
  {
    title: "Braiding side hustle",
    kind: "business",
    organization: "Start a business (illustrative)",
    deadline: null,
    items: [
      { id: "biz-register", label: "Decide: work as a sole trader or register a company", done: true, kind: "step" },
      { id: "biz-name", label: "Choose a business name and check nobody else uses it", done: false, kind: "step" },
      { id: "biz-tax", label: "Get an income tax number from SARS", done: false, kind: "step" },
      { id: "biz-account", label: "Open a separate account for business money", done: false, kind: "step" },
      { id: "biz-price", label: "Write a price list by style and time", done: false, kind: "step" },
      { id: "biz-support", label: "Ask SEDA or NYDA what support is open to you", done: false, kind: "step" },
    ],
  },
];

export default function JourneyPage() {
  const { checkHistory, checklists, addChecklist } = useVulaStore();
  const sortedChecks = [...checkHistory].sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));

  const addThandiExample = () => {
    const example: SavedChecklist = {
      id: "thandi-fictional-retail",
      title: "Retail learnership — Thandi's example",
      kind: "learnership",
      organization: "Fictional example",
      deadline: null,
      verdict: "needs_verification",
      items: [
        { id: "thandi-check", label: "Check the poster with Lwazi", done: true, kind: "step" },
        { id: "thandi-source", label: "Find the opportunity on the provider's official page", done: false, kind: "step" },
        { id: "thandi-id", label: "Prepare a certified ID copy", done: false, kind: "document" },
        { id: "thandi-results", label: "Prepare latest school results", done: false, kind: "document" },
        { id: "thandi-cv", label: "Prepare a CV", done: false, kind: "document" },
        { id: "thandi-apply", label: "Apply on the official page", done: false, kind: "step" },
      ],
      createdAt: new Date().toISOString(),
    };
    addChecklist(example);
  };

  const addReferenceExample = (template: Omit<SavedChecklist, "id" | "createdAt">) => {
    const id = `reference-${template.kind}-${template.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (checklists.some((item) => item.id === id)) return;
    addChecklist({ ...template, id, createdAt: new Date().toISOString() });
  };

  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">Your journey</p>
        <h1>Keep the next step in view.</h1>
        <p>Track real checks and saved checklists on this device. Lwazi helps you prepare; it does not submit applications.</p>
      </div>

      <section className="card">
        <div className="row row-between"><h2>My opportunities</h2><span className="pill">{checkHistory.length} saved check{checkHistory.length === 1 ? "" : "s"}</span></div>
        {sortedChecks.length === 0 ? <div className="empty-state">Your checks will appear here after you check a poster.</div> : (
          <div className="timeline">
            {sortedChecks.map((check) => {
              const checklist = checklists.find((item) => item.title === check.title);
              const prepared = checklist?.items.filter((item) => item.done).length ?? 0;
              return (
                <article className="timeline-item" key={check.id}>
                  <p className="small muted">{new Date(check.checkedAt).toLocaleString("en-ZA")}</p>
                  <div className="row row-between wrap"><h3>{check.title}</h3><VerdictBadge verdict={check.verdict} /></div>
                  <div className="row wrap">{stages.map(({ title, icon: Icon }, index) => {
                    const complete = index === 0 || (index === 2 && prepared > 0) || (index === 1 && check.opportunityType === "study");
                    return <span className={`pill${complete ? " v-verified" : ""}`} key={title}><Icon size={14} aria-hidden="true" /> {title}{complete ? " · done" : ""}</span>;
                  })}</div>
                  <p className="small muted">Next: {checklist ? `Prepare ${checklist.items.length - prepared} remaining checklist items.` : "Save a checklist in Prepare."}</p>
                  <Link className="call-link small" href="/prepare/">Open Prepare <ArrowRight size={14} aria-hidden="true" /></Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <p className="eyebrow">Illustrative scenario</p>
        <h2>Thandi’s first learnership application</h2>
        <p>Fictional example: Thandi checks a learnership poster, confirms the details on the provider’s official page, gathers her documents, then applies there.</p>
        {!checklists.some((item) => item.id === "thandi-fictional-retail") ? (
          <button className="button button-secondary" type="button" onClick={addThandiExample}>Add this example to Prepare</button>
        ) : <p className="message">This fictional example is already in Prepare.</p>}
      </section>

      <section className="card">
        <p className="eyebrow">Reference demo journeys</p>
        <h2>Fictional examples to explore</h2>
        <p className="small muted">These sample organisations and journeys are illustrative, not verified opportunities.</p>
        <div className="stack">
          {referenceExamples.map((template) => {
            const id = `reference-${template.kind}-${template.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
            const added = checklists.some((item) => item.id === id);
            return (
              <article className="receipt" key={id}>
                <h3>{template.title}</h3>
                <p className="small muted">{template.organization}</p>
                <p className="small">{template.items.length} example steps and document tasks</p>
                <button className="button button-secondary button-small" type="button" disabled={added} onClick={() => addReferenceExample(template)}>
                  {added ? "Added to Prepare" : "Add example to Prepare"}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
