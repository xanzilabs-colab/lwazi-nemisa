"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BadgeCheck, CircleAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { VerifyResponse } from "@/lib/types";

const reasonText: Record<string, string> = {
  ok: "The stamp is valid in the Lwazi issuer registry.",
  closed: "This opportunity has passed its closing date.",
  bad_signature: "The stamp could not be authenticated. It may have been copied or changed.",
  unknown: "This stamp code is not in the Lwazi issuer registry.",
  revoked: "The issuer has revoked this stamp.",
  malformed: "This code is not in the expected Lwazi stamp format.",
};

function VerifyContent() {
  const search = useSearchParams();
  const code = search.get("code")?.trim() ?? "";
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(code));

  useEffect(() => {
    if (!code) return;
    let active = true;
    void api.verify(code).then((response) => {
      if (active) setResult(response);
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : "Lwazi could not verify this stamp.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [code]);

  return (
    <section className="stack">
      <Link className="call-link" href="/"><ArrowLeft size={16} aria-hidden="true" /> Back to Lwazi</Link>
      <div className="hero hero-soft">
        <p className="eyebrow">Issuer stamp check</p>
        <h1>Check a Lwazi Verified stamp.</h1>
        <p>This page checks a stamp code with the Lwazi service. A valid stamp is not a funding guarantee.</p>
      </div>
      {!code && <div className="message message-error" role="alert">No stamp code was included in this link.</div>}
      {loading && <div className="card"><span className="spinner" /> Checking the issuer registry…</div>}
      {error && <div className="message message-error" role="alert">{error}</div>}
      {result && (
        <article className={`card ${result.valid ? "message-success" : "message-warning"}`}>
          <div className="row">{result.valid ? <BadgeCheck size={24} aria-hidden="true" /> : <CircleAlert size={24} aria-hidden="true" />}<h2>{result.valid ? "Stamp is valid" : "Stamp is not verified"}</h2></div>
          <p>{reasonText[result.reason] ?? result.reason.replaceAll("_", " ")}</p>
          {result.issuer && <p><strong>Issuer:</strong> {result.issuer}</p>}
          {result.title && <p><strong>Opportunity:</strong> {result.title}</p>}
          {result.deadline && <p><strong>Closing date:</strong> {result.deadline}</p>}
          {result.closed && <p className="message message-warning">This opportunity is closed. Do not rely on an old poster.</p>}
          {result.valid && result.url && <a className="button" href={result.url} target="_blank" rel="noopener noreferrer">Open the official page <ArrowUpRight size={16} aria-hidden="true" /></a>}
        </article>
      )}
      <p className="disclaimer">Only use an official page to apply. If you have concerns, ask the issuer using contact details from its official website.</p>
    </section>
  );
}

export default function VerifyPage() {
  return <Suspense fallback={<div className="empty-state">Loading stamp details…</div>}><VerifyContent /></Suspense>;
}
