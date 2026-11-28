"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";
import { useVulaStore } from "@/lib/store";

interface VerificationRow {
  id: string;
  submission_type: "text" | "url" | "image";
  submitted_text: string;
  verdict: string;
  reason: string;
  source_url: string | null;
  extracted: { title?: string; org?: string; kind?: string };
  comparison: {
    mismatches?: { field: string; claimed: string; official: string }[];
  } | null;
  evidence: { id?: string; label?: string; severity?: string }[];
  source_urls: { url: string; role: string; retrievedAt: string }[];
  checks_not_completed: string[];
  generated_listing: Record<string, unknown> | null;
  checked_at: string;
}

export default function ChecksPage() {
  const [rows, setRows] = useState<VerificationRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const localRows = useVulaStore((state) => state.checkHistory);

  useEffect(() => {
    const load = async () => {
      const client = getSupabaseClient();
      if (!client) {
        setError("Cloud history is unavailable. Showing checks saved on this device.");
        setLoading(false);
        return;
      }
      const token = (await client.auth.getSession()).data.session?.access_token;
      if (!token) {
        setError("Sign in to view cloud history. Checks saved on this device are shown below.");
        setLoading(false);
        return;
      }
      const response = await fetch("/api/verifications", { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        setError(`Could not load cloud history: ${await response.text()}`);
        setLoading(false);
        return;
      }
      setRows(await response.json());
      setLoading(false);
    };
    void load().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? `Could not load cloud history: ${loadError.message}` : "Could not load cloud history.");
      setLoading(false);
    });
  }, []);

  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">My checks</p>
        <h1>Saved verification history</h1>
        <p>Open previous results and review the official-source evidence.</p>
      </div>
      {error && <div className="message message-warning">{error}</div>}
      {localRows.length > 0 && (
        <section className="stack" aria-labelledby="local-checks-heading">
          <div><p className="eyebrow">On this device</p><h2 id="local-checks-heading">Saved checks</h2></div>
          {localRows.map((row) => (
            <article className="card" key={`local-${row.id}`}>
              <p className="eyebrow">{(row.level ?? row.verdict).replaceAll("_", " ")}</p>
              <h3>{row.title || "Checked opportunity"}</h3>
              <p>{row.reason || row.snippet || "No saved summary is available."}</p>
              {row.sourceUrl && <a className="call-link" href={row.sourceUrl} target="_blank" rel="noopener noreferrer">Official source</a>}
              <p className="small muted">{new Date(row.checkedAt).toLocaleString("en-ZA")}</p>
              <details><summary>Review saved text</summary><p>{row.snippet || "No text was saved."}</p></details>
            </article>
          ))}
        </section>
      )}
      {rows.length > 0 && (
        <section className="stack" aria-labelledby="cloud-checks-heading">
          <div><p className="eyebrow">Synced to your account</p><h2 id="cloud-checks-heading">Cloud verification history</h2></div>
      {rows.map((row) => (
        <article className="card" key={row.id}>
          <p className="eyebrow">{row.verdict}</p>
          <h2>{row.extracted.title || row.extracted.org || "Checked opportunity"}</h2>
          <p>{row.reason}</p>
          {row.source_url && <a className="call-link" href={row.source_url} target="_blank" rel="noopener noreferrer">Official source</a>}
          <p className="small muted">{new Date(row.checked_at).toLocaleString("en-ZA")}</p>
          <details>
            <summary>Open full report</summary>
            <div className="stack">
              <p><strong>Submission type:</strong> {row.submission_type}</p>
              <p><strong>Opportunity:</strong> {row.extracted.kind || "Opportunity"}{row.extracted.org ? ` · ${row.extracted.org}` : ""}</p>
              <p><strong>Submitted content:</strong> {row.submitted_text}</p>
              {row.evidence.length > 0 && <div><h3>Evidence and checks</h3><ul className="list">{row.evidence.map((item, index) => <li key={`${item.id ?? item.label}-${index}`}><span>{item.label ?? "Check"}{item.severity ? ` (${item.severity})` : ""}</span></li>)}</ul></div>}
              {row.comparison?.mismatches?.length ? <div><h3>Differences</h3><ul className="list">{row.comparison.mismatches.map((item) => <li key={item.field}><span><strong>{item.field}:</strong> submitted “{item.claimed}”; official “{item.official}”</span></li>)}</ul></div> : null}
              {row.checks_not_completed.length > 0 && <div><h3>Checks not completed</h3><ul className="list">{row.checks_not_completed.map((item) => <li key={item}><span>{item}</span></li>)}</ul></div>}
              {row.source_urls.length > 0 && <div><h3>Retrieved sources</h3><ul className="list">{row.source_urls.map((source, index) => <li key={`${source.url}-${index}`}><span>{source.role}: <a className="call-link" href={source.url} target="_blank" rel="noopener noreferrer">{source.url}</a><br /><span className="small muted">Retrieved {new Date(source.retrievedAt).toLocaleString("en-ZA")}</span></span></li>)}</ul></div>}
              {row.generated_listing && <p><strong>Generated opportunity ID:</strong> {String(row.generated_listing.id ?? "Available")}</p>}
            </div>
          </details>
          <Link className="button button-secondary" href="/check/">Check another opportunity</Link>
        </article>
      ))}
        </section>
      )}
      {!loading && rows.length === 0 && localRows.length === 0 && <div className="empty-state">No verification history yet.</div>}
      {loading && <div className="empty-state" role="status">Loading saved checks…</div>}
    </section>
  );
}
