"use client";

import Link from "next/link";
import type { Job } from "@/lib/apply/jobs";

export function ApplyAssistant({ job, onClose, onCancel }: { job: Job | null; onClose: () => void; onCancel: () => void }) {
  if (!job) return null;
  const documentsNeeded = /required documents:|documents need attention|upload needed/i.test(`${job.step} ${job.msg}`);
  const detailsNeeded = /required details:|required fields need attention/i.test(`${job.step} ${job.msg}`);
  const documentsSelected = job.log.some((line) => line.includes("provider's receipt cannot be confirmed"));
  return (
    <div className="apply-overlay" role="dialog" aria-modal="true" aria-label="Application assistant">
      <div className="apply-sheet">
        <div className="apply-sheet-head">
          <span className={`apply-status apply-status-${job.status}`}>{job.status.replace("_", " ")}</span>
          <button className="lnk" type="button" onClick={onClose}>Close</button>
        </div>
        <h2>Application assistant</h2>
        {(job.organization || job.title) && <p>{job.organization ? `${job.organization} · ` : ""}{job.title ?? ""}</p>}
        <p className="apply-step">{job.step || "Starting"}</p>
        {job.status === "needs_you" && documentsNeeded && (
          <Link
            className="button button-secondary button-block"
            href="/profile/personal-information#documents"
            onClick={onClose}
          >
            Add the missing document
          </Link>
        )}
        {job.status === "needs_you" && detailsNeeded && (
          <Link className="button button-secondary button-block" href="/profile/personal-information#personal" onClick={onClose}>
            Complete missing profile details
          </Link>
        )}
        <ol className="apply-log">
          {job.log.map((line, index) => <li key={`${line}-${index}`}>{line}</li>)}
        </ol>
        {documentsSelected && <p className="message">Documents are selected in the form, but the provider’s receipt is not confirmed. Verify each upload on the official page before submitting.</p>}
        {job.status === "ready" && <div className="apply-ready">Ready for your review. Switch to the browser window and press Submit yourself.</div>}
        {["queued", "running", "needs_you"].includes(job.status) && <button className="button button-secondary button-block" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}
