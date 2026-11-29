"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Html5Qrcode as Html5QrcodeInstance } from "html5-qrcode";
import { AlertTriangle, ArrowRight, ArrowUpRight, Camera, Check, ClipboardPaste, Copy, QrCode, ShieldCheck, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { ChecklistView } from "@/components/ChecklistView";
import { EvidenceReceipt } from "@/components/EvidenceReceipt";
import { VerdictBadge } from "@/components/VerdictBadge";
import { WarningCardView } from "@/components/WarningCardView";
import { scrubPosterText } from "@/lib/storage";
import { useVulaStore } from "@/lib/store";
import type { CheckResponse, ChecklistItem, SavedChecklist, VerifyResponse } from "@/lib/types";
import type { VerifyResult } from "@/lib/verify/types";
import { toSavedVerdict } from "@/lib/verify/verdict";
import { getSupabaseClient } from "@/lib/supabase";

type InputTab = "text" | "image" | "stamp";
const stages = ["Reading", "Checking sources", "Writing your result"];
const resultAssessment: Record<VerifyResult["level"], { title: string; strength: string }> = {
  verified: {
    title: "Verified on the official site",
    strength: "Strong match",
  },
  caution: {
    title: "Be careful",
    strength: "Mixed evidence",
  },
  fake: {
    title: "Suspicious. Do not pursue",
    strength: "High risk",
  },
  unverified: {
    title: "Couldn't verify",
    strength: "Limited evidence",
  },
};
const sourceRoleLabel: Record<VerifyResult["sources"][number]["role"], string> = {
  official: "Organizer source",
  intermediary: "Verified administrator",
  application: "Application step",
  crawled: "Crawled link · not independently verified",
  submitted: "Submitted link",
};

async function verificationAuthHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  if (!client) return {};
  const token = (await client.auth.getSession()).data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function stampCodeFrom(value: string): string {
  const query = value.match(/[?&]code=([^&#]+)/i);
  if (query?.[1]) return decodeURIComponent(query[1]);
  const path = value.match(/\/verify\/([^/?#]+)/i);
  return path?.[1] ? decodeURIComponent(path[1]) : value.trim();
}

function titleFrom(response: CheckResponse, text: string): string {
  return response.claims.employer || text.split(/\r?\n/)[0]?.slice(0, 100) || "Checked opportunity";
}

function requirementParts(value: string): { label: string; detail: string } {
  const colon = value.indexOf(":");
  if (colon > 0 && colon <= 48) {
    return { label: value.slice(0, colon).trim(), detail: value.slice(colon + 1).trim() };
  }
  return { label: "Additional requirement", detail: value };
}

async function imageAsJpeg(file: File): Promise<{ image_base64: string; mime: string }> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    image.src = objectUrl;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot resize the poster image.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("Lwazi could not prepare this image."));
      }, "image/jpeg", 0.8);
    });
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the poster image."));
      reader.onerror = () => reject(new Error("Could not read the poster image."));
      reader.readAsDataURL(blob);
    });
    return { image_base64: dataUrl.split(",")[1], mime: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function CheckPage() {
  const router = useRouter();
  const [tab, setTab] = useState<InputTab>("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CheckResponse | null>(null);
  const [offline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stampValue, setStampValue] = useState("");
  const [stampResult, setStampResult] = useState<{ code: string; result: VerifyResponse } | null>(null);
  const [stampBusy, setStampBusy] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [stage, setStage] = useState(0);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifySteps, setVerifySteps] = useState<string[]>([]);
  const [verifyDoneSteps, setVerifyDoneSteps] = useState<string[]>([]);
  const [online, setOnline] = useState(true);
  const previewRef = useRef<HTMLInputElement>(null);
  const scannerId = "vula-qr-scanner";
  const { settings, addCheck, addChecklist, checklists } = useVulaStore();
  const trustedAdult = settings.gradeMode || result?.trusted_adult_prompt === true;

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!scannerOpen) return;
    let active = true;
    let qr: Html5QrcodeInstance | undefined;
    void import("html5-qrcode").then(async ({ Html5Qrcode }) => {
      if (!active) return;
      const scanner = new Html5Qrcode(scannerId);
      qr = scanner;
      try {
        await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, (value) => {
          setStampValue(stampCodeFrom(value));
          setScannerOpen(false);
        }, () => undefined);
      } catch {
        setError("Camera access was not available. Enter the stamp code instead.");
        setScannerOpen(false);
      }
    }).catch(() => {
      setError("The QR scanner could not load. Enter the stamp code instead.");
      setScannerOpen(false);
    });
    return () => {
      active = false;
      if (qr) void qr.stop().catch(() => setError("The QR camera did not stop cleanly."));
    };
  }, [scannerOpen]);

  const saveResultChecklist = (items: ChecklistItem[], officialUrl?: string) => {
    if (!result) return;
    const title = titleFrom(result, text);
    const checklist: SavedChecklist = {
      id: crypto.randomUUID(),
      title,
      kind: result.claims.opportunity_type === "other" ? "job" : result.claims.opportunity_type,
      organization: result.claims.employer ?? "Opportunity",
      deadline: result.claims.deadline,
      items,
      verdict: result.verdict,
      officialUrl: officialUrl ?? (result.stamp?.valid ? result.stamp.url : undefined),
      createdAt: new Date().toISOString(),
    };
    addChecklist(checklist);
    setNotice("Checklist saved in Prepare on this device.");
  };

  const runVerify = async () => {
    if (tab === "text" && !text.trim()) {
      setError("Paste a link or the text of the post first.");
      return;
    }
    if (tab === "image" && !file) {
      setError("Choose a poster image first.");
      previewRef.current?.focus();
      return;
    }
    setError("");
    setVerifyResult(null);
    setVerifySteps([]);
    setVerifyDoneSteps([]);
    setStage(0);
    setBusy(true);
    try {
      let body: { text?: string; image_base64?: string; mime?: string } = { text: text.trim() };
      if (tab === "image" && file) {
        const image = await imageAsJpeg(file);
        let browserText = "";
        try {
          const { recognize } = await import("tesseract.js");
          const ocr = await recognize(file, "eng");
          browserText = ocr.data.text?.trim() ?? "";
        } catch {
          browserText = "";
        }
        body = {
          text: browserText ? `OCR POSTER TEXT:\n${browserText}` : "",
          image_base64: `data:${image.mime};base64,${image.image_base64}`,
          mime: image.mime,
        };
      }
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) throw new Error(await response.text());
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const message = JSON.parse(line) as {
            step?: string;
            result?: VerifyResult;
            error?: string;
            submittedText?: string;
            submissionType?: "text" | "url" | "image";
          };
          if (message.step) {
            setStage((current) => Math.min(current + 1, stages.length - 1));
            setVerifyDoneSteps((current) => current.includes(message.step!) ? current : [...current, message.step!]);
            setVerifySteps((current) => current[current.length - 1] === message.step ? current : [...current, message.step!]);
          }
          if (message.error) setError(message.error);
          if (message.result) {
            setVerifyResult(message.result);
            const level = message.result.level;
            const submittedText = message.submittedText ?? text.trim();
            addCheck({
              id: crypto.randomUUID(),
              verdict: toSavedVerdict(level),
              snippet: scrubPosterText(submittedText),
              title: message.result.extracted.title || "Verified post",
              opportunityType: message.result.extracted.kind.toLowerCase(),
              checkedAt: new Date().toISOString(),
              level,
              reason: message.result.reason,
              sourceUrl: message.result.sourceUrl,
            });
            const headers = await verificationAuthHeaders();
            if (headers.Authorization) {
              const saved = await fetch("/api/verifications", {
                method: "POST",
                headers: { "Content-Type": "application/json", ...headers },
                body: JSON.stringify({
                  submittedText,
                  submissionType: message.submissionType ?? "text",
                  verdict: message.result!.level,
                  reason: message.result!.reason,
                  sourceUrl: message.result!.sourceUrl,
                  extracted: message.result!.extracted,
                  comparison: message.result!.compare ?? null,
                  evidence: message.result!.signals,
                  sources: message.result!.sources,
                  checksNotCompleted: message.result!.checksNotCompleted,
                  generatedListing: message.result!.card ?? null,
                }),
              });
              if (!saved.ok) setNotice("The report was checked but could not be saved to My Checks. " + (await saved.text()).slice(0, 180));
            } else {
              setNotice("Sign in to save this report to My Checks.");
            }
          }
        }
      }
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Could not verify this post.");
    } finally {
      setBusy(false);
    }
  };

  const checkStamp = async () => {
    const code = stampCodeFrom(stampValue);
    if (!code) {
      setError("Enter a Lwazi stamp code or scan its QR.");
      return;
    }
    setError("");
    setStampBusy(true);
    try {
      const response = await api.verify(code);
      setStampResult({ code, result: response });
      setResult(null);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Could not verify this stamp.");
    } finally {
      setStampBusy(false);
    }
  };

  const checklistItems: ChecklistItem[] = !result
    ? []
    : result.checklist?.length
      ? result.checklist.map((item, index) => ({
          id: `${index}-${item.item}`,
          label: item.item,
          done: item.done,
          kind: "document",
        }))
      : result.claims.requirements.documents.length
        ? result.claims.requirements.documents.map((item, index) => ({
            id: `document-${index}`,
            label: item,
            done: false,
            kind: "document",
          }))
        : [
            { id: "confirm", label: "Confirm the current eligibility rules on the official provider site", done: false, kind: "step" },
            { id: "documents", label: "Gather the documents requested by the provider", done: false, kind: "document" },
            { id: "submit", label: "Complete and submit the application on the official site", done: false, kind: "step" },
          ];
  const verifiedUrl = result?.stamp?.valid && result.stamp.url
    ? result.stamp.url
    : result?.verdict === "verified" &&
        result.evidence.some((item) => item.check === "Official route") &&
        result.claims.domains[0]
      ? `https://${result.claims.domains[0]}`
      : undefined;
  const trustedText = result?.trusted_adult_message;

  return (
    <section className="stack">
      <div className="hero hero-soft">
        <p className="eyebrow">Check</p>
        <h1>Is this opportunity real?</h1>
        <p>Paste a poster, add a screenshot or check a Lwazi stamp. Lwazi explains the signs; it never judges a person.</p>
      </div>

      <section className="card">
        <div className="tab-switch" role="tablist" aria-label="Check input type">
          <button type="button" role="tab" aria-selected={tab === "text"} onClick={() => setTab("text")}><ClipboardPaste size={15} aria-hidden="true" /> Paste text</button>
          <button type="button" role="tab" aria-selected={tab === "image"} onClick={() => setTab("image")}><Camera size={15} aria-hidden="true" /> Screenshot</button>
          <button type="button" role="tab" aria-selected={tab === "stamp"} onClick={() => setTab("stamp")}><QrCode size={15} aria-hidden="true" /> Scan stamp</button>
        </div>

        {tab === "text" && (
          <>
            <label className="label" htmlFor="poster-text">Poster text or link
            </label>
            <textarea id="poster-text" className="textarea" value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste the opportunity poster text here…" />
          </>
        )}

        {tab === "image" && (
          <>
            <label className="file-drop" htmlFor="poster-image">
              <span className="file-drop-icon"><Upload size={20} aria-hidden="true" /></span>
              <strong>Upload or photograph a poster</strong>
              <span className="small muted">Click or tap anywhere in this box to choose an image. Resized to 1600 px and sent for this check only.</span>
              <input ref={previewRef} id="poster-image" type="file" accept="image/*" capture="environment" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {file && <p className="small muted">Selected image: {file.name}</p>}
            {!online && <div className="message message-warning">Needs a connection. Image checks are not available offline.</div>}
          </>
        )}

        {tab === "stamp" && (
          <div className="stack">
            {!online && <div className="message message-warning">Needs a connection to verify issuer stamps.</div>}
            <label className="label" htmlFor="stamp-code">Lwazi stamp code or verification link
              <input id="stamp-code" className="field" value={stampValue} onChange={(event) => setStampValue(event.target.value)} placeholder="Paste code or link" />
            </label>
            <div className="row wrap">
              <button className="button button-secondary" type="button" onClick={() => setScannerOpen((open) => !open)}>
                <QrCode size={17} aria-hidden="true" /> {scannerOpen ? "Stop camera" : "Scan QR with camera"}
              </button>
              <button className="button" type="button" disabled={stampBusy || !online} onClick={() => void checkStamp()}>
                <ShieldCheck size={17} aria-hidden="true" /> {stampBusy ? "Checking stamp…" : "Check stamp"}
              </button>
            </div>
            {scannerOpen && <div id={scannerId} className="qr-box" aria-label="QR camera scanner" />}
            {stampResult && <StampResultCard code={stampResult.code} result={stampResult.result} />}
          </div>
        )}

        {tab !== "stamp" && (
          <button className="button button-block" type="button" disabled={busy} onClick={() => void runVerify()}>
            {busy ? <><span className="spinner" /> Verifying…</> : <><ShieldCheck size={18} aria-hidden="true" /> {tab === "image" ? "Verify poster image" : "Verify official source"}</>}
          </button>
        )}
        {busy && <div className="loading-steps" aria-live="polite">{stages.map((label, index) => <div className={`loading-step${stage === index ? " active" : ""}`} key={label}>{stage > index ? <Check size={16} aria-hidden="true" /> : stage === index ? <span className="spinner" /> : <span className="step-icon">{index + 1}</span>}{label}</div>)}</div>}
        {error && <div className="message message-error" role="alert">{error}</div>}
        {notice && <div className="message message-success" role="status">{notice}</div>}
      </section>

      {(verifySteps.length > 0 || verifyResult) && (
        <article className="result-card">
          {verifySteps.length > 0 && (
            <div className="verify-progress">
              {verifySteps.map((step) => <div key={step} className={verifyDoneSteps.includes(step) ? "verify-step done" : "verify-step"}><Check size={16} aria-hidden="true" /> {step}</div>)}
            </div>
          )}
          {verifyResult && (
            <>
              <div className={`verify-result-head verify-evidence-${verifyResult.level}`}>
                <div>
                  <strong className="verify-result-label">{resultAssessment[verifyResult.level].title}</strong>
                  <p>{verifyResult.reason}</p>
                </div>
                <div className="verify-confidence" aria-label={`Evidence strength: ${resultAssessment[verifyResult.level].strength}`}>
                  <span>Evidence</span>
                  <strong>{resultAssessment[verifyResult.level].strength}</strong>
                </div>
              </div>
              {verifyResult.signals.length > 0 && (
                <section className="verify-signals">
                  <h3>Safety signals</h3>
                  <ul className="verify-signal-list">
                    {verifyResult.signals.map((signal) => (
                      <li className={`verify-signal verify-signal-${signal.severity}`} key={signal.id}>
                        <AlertTriangle size={17} aria-hidden="true" />
                        <span>{signal.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="verify-opportunity-card">
                <div className="verify-opportunity-heading">
                  <div>
                    <span className="verify-org">{verifyResult.extracted.org || "Organisation not identified"}</span>
                    <h3>{verifyResult.extracted.title || "Opportunity details"}</h3>
                  </div>
                  {verifyResult.extracted.kind !== "Other" && (
                    <span className="verify-kind">{verifyResult.extracted.kind}</span>
                  )}
                </div>
                <div className="verify-facts">
                  {verifyResult.extracted.closing && (
                    <div><span>Closing date</span><strong>{verifyResult.extracted.closing}</strong></div>
                  )}
                  {(verifyResult.extracted.venue || verifyResult.extracted.location) && (
                    <div><span>Location</span><strong>{verifyResult.extracted.venue || verifyResult.extracted.location}</strong></div>
                  )}
                </div>
                {verifyResult.extracted.requirements.length > 0 && (
                  <div className="verify-requirement-block">
                    <div className="verify-requirement-heading">
                      <h4>Eligibility</h4>
                      <span>{verifyResult.extracted.requirements.length} criteria</span>
                    </div>
                    <ul className="verify-requirements">
                      {verifyResult.extracted.requirements.map((requirement, index) => {
                        const parts = requirementParts(requirement);
                        return (
                          <li key={`${index}-${requirement}`}>
                            <details className="verify-requirement">
                              <summary>
                                <strong>{parts.label}</strong>
                                <span>Details</span>
                              </summary>
                              <p>{parts.detail}</p>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {verifyResult.extracted.summary && (
                  <details className="verify-description">
                    <summary>View extracted overview</summary>
                    <p>{verifyResult.extracted.summary}</p>
                  </details>
                )}
              </section>
              {verifyResult.compare?.mismatches.length ? (
                <section className="verify-mismatches">
                  <h3>Differences to review</h3>
                  <div className="verify-mismatch-grid">
                    {verifyResult.compare.mismatches.map((mismatch) => (
                      <article className="verify-mismatch" key={mismatch.field}>
                        <h4>{mismatch.field}</h4>
                        <p><strong>Submitted</strong><span>{mismatch.claimed || "Not stated"}</span></p>
                        <p><strong>Official source</strong><span>{mismatch.official || "Not stated"}</span></p>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}
              {verifyResult.sources.length > 0 && (
                <section className="verify-sources">
                  <h3>Source trail</h3>
                  <div className="verify-source-grid">
                    {verifyResult.sources.map((source) => (
                      <article className="verify-source-card" key={`${source.role}-${source.url}`}>
                        <span className={`verify-source-role verify-source-role-${source.role}`}>{sourceRoleLabel[source.role]}</span>
                        <strong className="verify-source-title">{source.title || source.domain}</strong>
                        <a className="verify-source-link" href={source.url} target="_blank" rel="noopener noreferrer">
                          {source.domain || source.url}<ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                        <small>Retrieved {new Date(source.retrievedAt).toLocaleString("en-ZA")}</small>
                        {source.redirects?.length ? (
                          <details className="verify-redirects">
                            <summary>Redirect trail</summary>
                            <ol>{source.redirects.map((redirect) => <li key={redirect}>{redirect}</li>)}</ol>
                          </details>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {verifyResult.checksNotCompleted.length > 0 && (
                <details className="verify-incomplete">
                  <summary>Checks not completed ({verifyResult.checksNotCompleted.length})</summary>
                  <ul>{verifyResult.checksNotCompleted.map((item) => <li key={item}>{item}</li>)}</ul>
                </details>
              )}
              {verifyResult.sourceUrl && verifyResult.sources.length === 0 && (
                <p className="verify-fallback-source">Source: <a className="call-link" href={verifyResult.sourceUrl} target="_blank" rel="noopener noreferrer">Open source</a></p>
              )}
              {verifyResult.card && (
                <div className="apply-cta">
                  <button className="button" type="button" onClick={() => {
                    const card = verifyResult.card!;
                    const checklistId = `verified-${card.id}`;
                    if (!checklists.some((item) => item.id === checklistId)) {
                      const kind = card.opportunityType.toLowerCase();
                      addChecklist({
                        id: checklistId,
                        title: card.title,
                        kind: kind === "bursary" || kind === "learnership" || kind === "internship" || kind === "job"
                          ? kind
                          : "study",
                        organization: card.organisation,
                        deadline: null,
                        items: [
                          { id: `${checklistId}-details`, label: "Review the verified opportunity details", done: false, kind: "step" },
                          { id: `${checklistId}-documents`, label: "Gather the required documents", done: false, kind: "document" },
                          { id: `${checklistId}-apply`, label: "Complete the application on the official site", done: false, kind: "step" },
                        ],
                        verdict: "verified",
                        officialUrl: card.applyUrl,
                        createdAt: new Date().toISOString(),
                      });
                    }
                    setNotice("Added to My Applications.");
                  }}>Add to My Applications</button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent("lwazi-apply", { detail: { url: verifyResult.card!.applyUrl } }))}
                  >Open official application</button>
                  <p className="small">Opens in a new tab in this browser; Lwazi will not autofill or submit the form.</p>
                </div>
              )}
            </>
          )}
        </article>
      )}

      {result && (
        <div className="stack" aria-live="polite">
          {trustedAdult && result.verdict !== "verified" && (
            <div className="message message-warning">
              <p className="eyebrow">Before you reply</p>
              <strong>Show this to a parent, guardian or trusted adult.</strong>
              <p>Do not send money, your ID or private information until you check it together.</p>
              {settings.gradeMode && <p className="small"><a className="call-link" href="tel:0800222777">Human trafficking helpline: 0800 222 777</a> · <a className="call-link" href="tel:10111">SAPS: 10111</a></p>}
            </div>
          )}
          {offline && <div className="message message-warning"><strong>Offline check (limited): not as thorough</strong><br />This check does not verify sources, stamps, or Radar matches. It can never say Verified.</div>}
          <article className="result-card">
            <VerdictBadge verdict={result.verdict} offline={offline} />
            <h2>{result.verdict === "verified" ? "A source matched this opportunity" : result.verdict === "needs_verification" ? "More checking is needed" : result.verdict === "suspicious" ? "This poster has warning signs" : "This matches a confirmed campaign"}</h2>
            {result.signal_band && <span className="pill">Wording signal: {result.signal_band}</span>}
            <div>
              <h3>Why Lwazi says this</h3>
              <ul className="list">{result.reasons.map((reason) => <li key={reason}><AlertTriangle size={17} aria-hidden="true" /><span>{reason}</span></li>)}</ul>
            </div>
            {result.evidence.length > 0 && <div><h3>Evidence receipts</h3><EvidenceReceipt evidence={result.evidence} /></div>}
            {offline && <p className="disclaimer">Limited offline wording check only. No official sources, stamps or Radar matches were checked.</p>}
            {result.radar?.repeat && <span className="pill v-suspicious">Seen {result.radar.seen} times by Lwazi users</span>}
            <div>
              <h3>What to do next</h3>
              <ul className="list">{result.next_steps.map((step) => <li key={step}><Check size={17} aria-hidden="true" /><span>{step}</span></li>)}</ul>
            </div>
            {result.contacts.length > 0 && (
              <div>
                <h3>People who can help</h3>
                <div className="stack">{result.contacts.map((contact) => <a className="call-link" href={`tel:${contact.number.replace(/[^\d+]/g, "")}`} key={`${contact.name}-${contact.number}`}>{contact.name}: {contact.number}</a>)}</div>
              </div>
            )}
            {result.translated && result.english_view && (
              <div className="message"><strong>Translated from {result.languages_found.join(", ") || "another language"} (approximate)</strong><p>{result.english_view}</p><details><summary>Original text</summary><p>{text}</p></details></div>
            )}
            <div className="disclaimer">
              <strong>Opportunity details</strong>
              <p>Organisation: {result.claims.employer || "Not identified"}</p>
              <p>Type: {result.claims.opportunity_type}{result.claims.deadline ? ` · Closing ${result.claims.deadline}` : ""}</p>
              {result.claims.domains.length > 0 && <p>Websites mentioned: {result.claims.domains.join(", ")}</p>}
            </div>
            {result.eligibility && (
              <div className="message">
                <strong>Eligibility: {result.eligibility.status.replace("_", " ")}</strong>
                {result.eligibility.met.map((item) => <p key={item}>Met: {item}</p>)}
                {result.eligibility.gaps.map((item) => <p key={item}>Gap: {item}</p>)}
                {result.eligibility.missing_documents.map((item) => <p key={item}>Document missing: {item}</p>)}
              </div>
            )}
            {result.notes.map((note) => <p className="small muted" key={note}>{note}</p>)}
            {(result.verdict === "verified" || result.verdict === "needs_verification") && (
              <>
                {!offline && <ChecklistView key={`${result.verdict}-${result.claims.employer ?? "opportunity"}`} items={checklistItems} onSave={(items) => saveResultChecklist(items, verifiedUrl)} />}
                {!offline && checklistItems.length > 0 && (
                  <div className="apply-cta">
                    <div><strong>Ready to take the next step?</strong><p>Lwazi saves your checklist, then opens the official application in a new tab in this browser. You complete and submit it there.</p></div>
                    <button className="button" type="button" disabled={!verifiedUrl} onClick={() => {
                      saveResultChecklist(checklistItems, verifiedUrl);
                      if (verifiedUrl) window.dispatchEvent(new CustomEvent("lwazi-apply", { detail: { url: verifiedUrl } }));
                      router.push("/prepare/");
                    }}>
                      Open official application <ArrowRight size={17} aria-hidden="true" />
                    </button>
                    {!verifiedUrl && <p className="small" role="status">An official application URL is required.</p>}
                  </div>
                )}
                {verifiedUrl && !offline && <a className="button button-block" href={verifiedUrl} target="_blank" rel="noopener noreferrer">Open the official page <ArrowUpRight size={16} aria-hidden="true" /></a>}
              </>
            )}
            {result.verdict !== "verified" && result.warning_card && <WarningCardView warning={result.warning_card} verdict={result.verdict.replace("_", " ")} onMessage={setNotice} />}
            {trustedText && result.verdict !== "verified" && (
              <section className="card">
                <div><p className="eyebrow">Ready message</p><h3>Ask a trusted adult</h3></div>
                <p className="message">{trustedText}</p>
                <button className="button button-secondary" type="button" onClick={() => void navigator.clipboard.writeText(trustedText).then(() => setNotice("Message copied.")).catch(() => setNotice("Copy is not available on this device."))}>
                  <Copy size={17} aria-hidden="true" /> Copy message
                </button>
                {typeof navigator !== "undefined" && "share" in navigator && <button className="button button-ghost" type="button" onClick={() => void navigator.share({ text: trustedText }).catch((shareError: unknown) => setNotice(shareError instanceof Error ? shareError.message : "Could not share the message."))}>Share message</button>}
              </section>
            )}
          </article>
        </div>
      )}
      {!result && !busy && <RecentChecks />}
    </section>
  );
}

function StampResultCard({ code, result }: { code: string; result: VerifyResponse }) {
  return (
    <div className={`message ${result.valid ? "message-success" : "message-warning"}`}>
      <strong>{result.valid ? "Valid Lwazi stamp" : "This stamp could not be confirmed"}</strong>
      <p>{result.reason.replaceAll("_", " ")}</p>
      {result.issuer && <p>Issuer: {result.issuer}</p>}
      {result.title && <p>Opportunity: {result.title}</p>}
      {result.deadline && <p>Deadline: {result.deadline}</p>}
      {result.closed && <p>This opportunity is closed.</p>}
      {result.url && <a className="call-link" href={result.url} target="_blank" rel="noopener noreferrer">Open the official page <ArrowUpRight size={13} aria-hidden="true" /></a>}
      <Link className="call-link" href={`/verify/?code=${encodeURIComponent(code)}`}>Open verification page <ArrowUpRight size={13} aria-hidden="true" /></Link>
    </div>
  );
}

function RecentChecks() {
  const { checkHistory } = useVulaStore();
  if (!checkHistory.length) return null;
  return (
    <section className="card">
      <h2>Recent checks</h2>
      <ul className="list">
        {checkHistory.slice(0, 5).map((check) => (
          <li className="table-row" key={check.id}>
            <span>{check.title}</span><VerdictBadge verdict={check.verdict} />
          </li>
        ))}
      </ul>
    </section>
  );
}
