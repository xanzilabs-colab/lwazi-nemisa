import { ShieldCheck } from "lucide-react";

const principles = [
  ["Code decides", "AI can help read and compare. The rules engine decides the verdict."],
  ["No accusations", "Lwazi describes warning signs in a poster. It never labels a person a scammer."],
  ["No promises", "Funding is never guaranteed. Check current rules with NSFAS and the provider."],
  ["Your application stays yours", "Lwazi helps you prepare. You submit only on the organisation’s official page."],
  ["Payment never changes a verdict", "An organisation cannot pay to improve a safety result."],
  ["Private by design", "The local app stores only scrubbed check snippets and checklist progress. It does not keep poster screenshots or identity documents."],
];

export default function AboutPage() {
  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">Responsible AI</p>
        <h1>Clear help. Honest limits.</h1>
        <p>Lwazi is a decision-support tool, not a guarantee. A result is one part of checking an opportunity.</p>
      </div>
      <div className="card">
        {principles.map(([title, detail]) => (
          <div className="roadmap-step" key={title}>
            <span className="step-icon"><ShieldCheck size={17} aria-hidden="true" /></span>
            <div><h2 className="section-title">{title}</h2><p className="small muted">{detail}</p></div>
          </div>
        ))}
      </div>
      <div className="message">
        <strong>What Radar stores</strong>
        <p>Radar groups scrubbed snippets and privacy-preserving fingerprints and salted hashes to identify repeated patterns. It is designed not to retain phone numbers or raw poster images.</p>
      </div>
      <div className="disclaimer">Illustrative course information must be confirmed with each institution. Lwazi never uses a person’s data to train its models.</div>
    </section>
  );
}
