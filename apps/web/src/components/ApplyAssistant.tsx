"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import type { Job } from "@/lib/apply/jobs";
import type { ApplyBatchRun } from "@/lib/apply/batch";
import type { ApplicationNotification } from "@/hooks/useApply";

interface ApplyAssistantProps {
  job: Job | null;
  applications: Job[];
  notifications: ApplicationNotification[];
  activityError: string;
  notificationError: string;
  batch: ApplyBatchRun | null;
  onAcknowledge: (id: string) => void;
  onClose: () => void;
  onCancel: (id: string) => void;
  onContinueBatch: () => void;
  onStopBatch: () => void;
}

const activeStatuses = new Set<Job["status"]>(["queued", "running", "needs_you", "ready"]);

function notificationHref(value: string) {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/prepare/";
}

export function ApplyAssistant({
  job,
  applications,
  notifications,
  activityError,
  notificationError,
  batch,
  onAcknowledge,
  onClose,
  onCancel,
  onContinueBatch,
  onStopBatch,
}: ApplyAssistantProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeButton.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const visibleApplications = job?.id && activeStatuses.has(job.status) && !applications.some((application) => application.id === job.id)
    ? [job, ...applications]
    : applications;
  const jobError = job?.status === "error" ? job : null;

  return (
    <div className="apply-overlay" role="dialog" aria-modal="true" aria-labelledby="apply-activity-title">
      <div className="apply-sheet">
        <div className="apply-sheet-head">
          <h2 id="apply-activity-title">Lwazi activity</h2>
          <button ref={closeButton} className="lnk" type="button" onClick={onClose}>Close</button>
        </div>
        {activityError && <p className="apply-error" role="alert">{activityError}</p>}
        {notificationError && <p className="apply-error" role="alert">{notificationError}</p>}
        {jobError && (
          <div className="message message-error" role="alert">
            <strong>{jobError.step || "Application stopped"}</strong>
            <p>{jobError.msg}</p>
          </div>
        )}
        {batch && (
          <section className="apply-batch" aria-labelledby="apply-batch-title">
            <div className="activity-section-heading">
              <h3 id="apply-batch-title">Batch Apply · {Math.min(batch.index + 1, batch.items.length)} of {batch.items.length}</h3>
              <span>{batch.status}</span>
            </div>
            {batch.items[batch.index] && <p><strong>{batch.items[batch.index].title}</strong></p>}
            <p className="small">
              {batch.status === "starting" && "Starting the next application…"}
              {batch.status === "running" && "Lwazi is filling this application. It will stop before final submission."}
              {batch.status === "review" && "Review the current application in the browser. Submit it yourself before continuing."}
              {batch.status === "complete" && (batch.message || "All selected applications were attempted.")}
              {batch.status === "stopped" && (batch.message || "Batch stopped.")}
              {batch.status === "review" && batch.message}
            </p>
            {batch.status === "running" && (
              <button className="button button-secondary button-small" type="button" onClick={onStopBatch}>
                Stop batch
              </button>
            )}
            {batch.status === "review" && (
              <button className="button button-secondary button-small" type="button" onClick={onContinueBatch}>
                {batch.index + 1 < batch.items.length ? "Continue to next application" : "Finish batch"}
              </button>
            )}
          </section>
        )}

        <section className="activity-section" aria-labelledby="active-applications-title">
          <div className="activity-section-heading">
            <h3 id="active-applications-title">Applications</h3>
            <span>{visibleApplications.length} active</span>
          </div>
          {visibleApplications.length === 0 ? (
            <p className="small muted">No active application sessions.</p>
          ) : (
            <div className="activity-application-list" aria-live="polite">
              {visibleApplications.map((application) => {
                const documentsNeeded = /required documents:|documents need attention|upload needed/i.test(`${application.step} ${application.msg}`);
                const detailsNeeded = /required details:|required fields need attention/i.test(`${application.step} ${application.msg}`);
                const documentsSelected = application.log.some((line) => line.includes("provider's receipt cannot be confirmed"));
                return (
                  <article className="activity-application" key={application.id}>
                    <div className="activity-application-heading">
                      <div>
                        <strong>{application.title || application.organization || "Application"}</strong>
                        {application.title && application.organization && <small>{application.organization}</small>}
                      </div>
                      <span className={`apply-status apply-status-${application.status}`}>{application.status.replace("_", " ")}</span>
                    </div>
                    <p className="apply-step" role="status">{application.step || "Starting"}</p>
                    {application.msg && application.msg !== application.step && <p className="small">{application.msg}</p>}
                    {documentsNeeded && (
                      <Link className="button button-secondary button-small" href="/profile/personal-information#documents">
                        Add missing document
                      </Link>
                    )}
                    {detailsNeeded && (
                      <Link className="button button-secondary button-small" href="/profile/personal-information#personal">
                        Complete profile details
                      </Link>
                    )}
                    {documentsSelected && (
                      <p className="message">
                        Documents are selected, but the provider’s receipt is not confirmed. Verify each upload before submitting.
                      </p>
                    )}
                    {application.log.length > 0 && (
                      <details className="activity-history">
                        <summary>Recent activity</summary>
                        <ol className="apply-log">
                          {application.log.slice(-6).map((line, index) => <li key={`${line}-${index}`}>{line}</li>)}
                        </ol>
                      </details>
                    )}
                    {["queued", "running", "needs_you"].includes(application.status) && (
                      <button className="button button-secondary button-small" type="button" onClick={() => onCancel(application.id)}>
                        Cancel
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="activity-section" aria-labelledby="activity-notifications-title">
          <div className="activity-section-heading">
            <h3 id="activity-notifications-title">Alerts and notifications</h3>
            {notifications.length > 0 && <span>{notifications.length} new</span>}
          </div>
          {notifications.length === 0 ? (
            <p className="small muted">No new application notifications.</p>
          ) : (
            <ul className="activity-notification-list">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <Link href={notificationHref(notification.href)} onClick={() => onAcknowledge(notification.id)}>
                    <strong>{notification.title}</strong>
                    <span>{notification.body}</span>
                    <small>{new Date(notification.created_at).toLocaleString("en-ZA")}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
