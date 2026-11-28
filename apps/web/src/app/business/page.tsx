"use client";

import { useState } from "react";
import { BriefcaseBusiness, CircleAlert, HandCoins } from "lucide-react";

const businessTypes = {
  beauty: {
    name: "Braiding and beauty",
    items: [
      "Decide: work as a sole trader or register a company",
      "Choose a business name and check nobody else uses it",
      "Get an income tax number from SARS",
      "Open a separate account for business money",
      "Write a price list by style and time",
      "Ask SEDA or NYDA what support is open to you",
    ],
    tip: "Start with a simple price list and a booking message customers can copy.",
  },
  food: {
    name: "Food and spaza",
    items: [
      "Decide: work as a sole trader or register a company",
      "Choose a business name and check nobody else uses it",
      "Ask your municipality which permits you need. Food businesses usually need a health certificate",
      "Get an income tax number from SARS",
      "Open a separate account for business money",
      "Ask SEDA or NYDA what support is open to you",
    ],
    tip: "Permits differ by municipality. Ask before you buy stock.",
  },
  clean: {
    name: "Cleaning and garden",
    items: [
      "Decide: work as a sole trader or register a company",
      "Choose a business name and check nobody else uses it",
      "Get an income tax number from SARS",
      "Write a price list by job size",
      "Collect proof of past work: photos and a customer who will vouch for you",
      "Ask SEDA or NYDA what support is open to you",
    ],
    tip: "Photos of finished jobs make your first ten customers easier.",
  },
  digital: {
    name: "Digital services",
    items: [
      "Decide: work as a sole trader or register a company",
      "Choose a business name and check nobody else uses it",
      "Get an income tax number from SARS",
      "Open a separate account for business money",
      "Build a one-page portfolio of three pieces of work",
      "Ask SEDA or NYDA what support is open to you",
    ],
    tip: "Three good samples beat a long list of promises.",
  },
} as const;

type BusinessType = keyof typeof businessTypes;
type RoadmapTab = "start" | "funding" | "safety";

const fundingSteps = [
  "Write a short plan: what you sell, who buys it, your costs and your price.",
  "Ask SEDA or NYDA what youth support is currently open to you.",
  "Check the funder’s official website and contact details independently.",
  "Read eligibility rules, deadlines and repayment terms before sharing documents.",
  "Keep copies of every application and never pay an agent to guarantee funding.",
];

const safetySteps = [
  "Be careful if someone promises guaranteed funding or asks for an upfront release fee.",
  "Do not send your PIN, OTP or banking password. A real application does not need them.",
  "Do not pay into a personal account or through a private WhatsApp contact.",
  "Find the organisation’s official contact details yourself, not from the message you received.",
  "Ask a trusted adult or business adviser to check the offer before you share information.",
];

export default function BusinessPage() {
  const [type, setType] = useState<BusinessType>("beauty");
  const [tab, setTab] = useState<RoadmapTab>("start");
  const roadmap = businessTypes[type];
  const steps = tab === "start" ? roadmap.items : tab === "funding" ? fundingSteps : safetySteps;

  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">Business roadmaps</p>
        <h1>Start small. Build with care.</h1>
        <p>Illustrative steps for young entrepreneurs. Confirm current registration, tax and funding requirements with the relevant organisation.</p>
      </div>
      <div className="tab-switch" role="tablist" aria-label="Business roadmap">
        <button type="button" role="tab" aria-selected={tab === "start"} onClick={() => setTab("start")}><BriefcaseBusiness size={15} aria-hidden="true" /> Start</button>
        <button type="button" role="tab" aria-selected={tab === "funding"} onClick={() => setTab("funding")}><HandCoins size={15} aria-hidden="true" /> Funding</button>
        <button type="button" role="tab" aria-selected={tab === "safety"} onClick={() => setTab("safety")}><CircleAlert size={15} aria-hidden="true" /> Avoid scams</button>
      </div>
      {tab === "start" && (
        <div className="row wrap">
          {(Object.keys(businessTypes) as BusinessType[]).map((key) => (
            <button className={`pill clickable${key === type ? " v-verified" : ""}`} type="button" aria-pressed={key === type} key={key} onClick={() => setType(key)}>{businessTypes[key].name}</button>
          ))}
        </div>
      )}
      <section className="card">
        <p className="eyebrow">{tab === "start" ? "Roadmap" : tab === "funding" ? "Finding support" : "Protect your business"}</p>
        <h2>{tab === "start" ? roadmap.name : tab === "funding" ? "Look for funding carefully" : "Check a funder before you respond"}</h2>
        <div>
          {steps.map((step, index) => (
            <div className="roadmap-step" key={step}>
              <span className="roadmap-number">{index + 1}</span><span>{step}</span>
            </div>
          ))}
        </div>
        {tab === "start" && <div className="message"><strong>First tip</strong><p>{roadmap.tip}</p></div>}
        {tab === "funding" && <div className="message"><strong>Illustrative guidance</strong><p>Support programmes and rules change. Lwazi does not promise funding.</p></div>}
        {tab === "safety" && <div className="message message-warning"><strong>Never share a PIN or OTP.</strong><p>Lwazi does not check business funders. Verify any offer with the organisation through its independently found official channels.</p></div>}
      </section>
      <p className="disclaimer">Illustrative guidance based on the Lwazi demo roadmaps. No external links are included here because the reference roadmap does not supply verified URLs.</p>
    </section>
  );
}
