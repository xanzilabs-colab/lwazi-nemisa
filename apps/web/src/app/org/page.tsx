"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { ArrowUpRight, BadgeCheck, BellRing, Building2, Download, Printer, RotateCw, ShieldAlert } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { IssuedPoster, Issuer, IssuerAlert, IssuerPosterRecord } from "@/lib/types";

type ConsoleTab = "posters" | "alerts";

export default function OrgPage() {
  const [issuers, setIssuers] = useState<Issuer[]>([]);
  const [issuerId, setIssuerId] = useState("");
  const [posters, setPosters] = useState<IssuerPosterRecord[]>([]);
  const [alerts, setAlerts] = useState<IssuerAlert[]>([]);
  const [issued, setIssued] = useState<IssuedPoster | null>(null);
  const [tab, setTab] = useState<ConsoleTab>("posters");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [qr, setQr] = useState("");
  const stampRef = useRef<HTMLDivElement>(null);
  const selectedIssuer = issuers.find((issuer) => String(issuer.id) === issuerId);

  useEffect(() => {
    let active = true;
    void api.issuers().then((list) => {
      if (!active) return;
      setIssuers(list);
      if (list.length) setIssuerId(String(list[0].id));
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : "Could not load issuers.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!issuerId) return;
    let active = true;
    const id = Number(issuerId);
    void Promise.all([api.posters(id), api.alerts(id)]).then(([posterRows, alertRows]) => {
      if (!active) return;
      setPosters(posterRows);
      setAlerts(alertRows);
    }).catch((requestError: unknown) => {
      if (active) setError(requestError instanceof Error ? requestError.message : "Could not load issuer records.");
    });
    return () => { active = false; };
  }, [issuerId]);

  useEffect(() => {
    if (!issued) return;
    void QRCode.toDataURL(issued.verify_url, { width: 240, margin: 1, color: { dark: "#0E1B3D", light: "#FFFFFF" } })
      .then(setQr)
      .catch(() => setError("The issuer stamp QR code could not be generated."));
  }, [issued]);

  const registerIssuer = async (form: FormData) => {
    const name = String(form.get("name") ?? "").trim();
    const kind = String(form.get("kind") ?? "").trim();
    const domain = String(form.get("domain") ?? "").trim();
    const contact_email = String(form.get("contact_email") ?? "").trim();
    if (!name || !kind || !domain || !contact_email) {
      setError("Complete each issuer field before registering.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const issuer = await api.registerIssuer({ name, kind, domain, contact_email });
      setIssuers((current) => [...current, issuer]);
      setIssuerId(String(issuer.id));
      setNotice("Issuer registered. Confirm ownership and details through your organisation’s own process.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Issuer registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const createPoster = async (form: FormData) => {
    if (!issuerId) {
      setError("Register or choose an issuer first.");
      return;
    }
    const title = String(form.get("title") ?? "").trim();
    const deadline = String(form.get("deadline") ?? "").trim();
    const url = String(form.get("url") ?? "").trim();
    if (!title) {
      setError("Add a poster title.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const poster = await api.createPoster(Number(issuerId), { title, deadline: deadline || undefined, url });
      setIssued(poster);
      setNotice("Lwazi Verified stamp created. Print the QR and code on the genuine poster.");
      setPosters(await api.posters(Number(issuerId)));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create this poster stamp.");
    } finally {
      setBusy(false);
    }
  };

  const createDemoIssuer = async () => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      let issuer: Issuer;
      try {
        issuer = await api.registerIssuer({
          name: "Sunrise Youth Fund",
          kind: "bursary provider (fictional demo)",
          domain: "sunriseyouth.org.za",
          contact_email: "demo@sunriseyouth.org.za",
        });
      } catch (requestError) {
        if (!(requestError instanceof ApiError) || requestError.status !== 409) throw requestError;
        const existing = (await api.issuers()).find((item) => item.name === "Sunrise Youth Fund");
        if (!existing) throw new Error("The demo issuer already exists but could not be loaded.");
        issuer = existing;
      }
      setIssuers((current) => current.some((item) => item.id === issuer.id) ? current : [...current, issuer]);
      setIssuerId(String(issuer.id));
      const poster = await api.createPoster(issuer.id, {
        title: "Sunrise Youth Fund bursary 2027",
        url: "https://sunriseyouth.org.za/apply",
      });
      localStorage.setItem("vula-demo-stamp-code", poster.stamp_code);
      setIssued(poster);
      setPosters(await api.posters(issuer.id));
      setNotice("Fictional demo issuer and stamp created. Its code is now available in the Check sample list.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create the demo issuer.");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (posterId: number) => {
    setError("");
    try {
      const response = await api.revokePoster(posterId);
      if (!response.ok) throw new Error("The poster was not found or was already removed.");
      setPosters(await api.posters(Number(issuerId)));
      setNotice("Stamp revoked.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not revoke the stamp.");
    }
  };

  const loadAlerts = async () => {
    if (!issuerId) return;
    setError("");
    try {
      setAlerts(await api.alerts(Number(issuerId)));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load impersonation alerts.");
    }
  };

  const downloadStamp = async () => {
    if (!stampRef.current) {
      setError("The stamp preview is not ready.");
      return;
    }
    try {
      const { toPng } = await import("html-to-image");
      const data = await toPng(stampRef.current, { pixelRatio: 2, backgroundColor: "#FFFFFF" });
      const link = document.createElement("a");
      link.href = data;
      link.download = `vula-stamp-${issued?.stamp_code ?? "poster"}.png`;
      link.click();
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not download the stamp PNG.");
    }
  };

  return (
    <section className="stack">
      <header className="console-hero">
        <div><p className="eyebrow">Lwazi Verified</p><h1>Issuer console</h1><p>Register an issuer, create a signed stamp for a real poster and review reports that may be impersonating your organisation.</p></div>
        <span className="pill">Demo registration · issuer vetting required for real launch</span>
      </header>
      {error && <div className="message message-error" role="alert">{error}</div>}
      {notice && <div className="message message-success" role="status">{notice}</div>}
      <section className="card">
        <div className="row row-between wrap"><div><p className="eyebrow">Quick demo</p><h2>Create a demo issuer + stamp</h2><p className="small">Creates a clearly fictional Sunrise Youth Fund example.</p></div><button className="button button-secondary" type="button" disabled={busy} onClick={() => void createDemoIssuer()}><RotateCw size={17} aria-hidden="true" /> Create demo issuer + stamp</button></div>
      </section>

      <div className="console-grid">
        <div className="stack">
          <section className="card">
            <div className="row"><Building2 size={20} aria-hidden="true" /><h2>Register an issuer</h2></div>
            <form onSubmit={(event) => { event.preventDefault(); void registerIssuer(new FormData(event.currentTarget)); }} className="stack">
              <label className="label">Organisation name<input className="field" name="name" required maxLength={120} /></label>
              <label className="label">Issuer type<input className="field" name="kind" required placeholder="Employer, bursary provider, training provider…" /></label>
              <label className="label">Official domain<input className="field" name="domain" required placeholder="example.org.za" /></label>
              <label className="label">Contact email<input className="field" name="contact_email" type="email" required /></label>
              <button className="button" type="submit" disabled={busy}>Register issuer</button>
            </form>
          </section>

          <section className="card">
            <h2>Create a poster stamp</h2>
            <label className="label" htmlFor="issuer-select">Choose issuer
              <select id="issuer-select" className="select" value={issuerId} onChange={(event) => setIssuerId(event.target.value)}>
                <option value="">Select an issuer</option>
                {issuers.map((issuer) => <option value={issuer.id} key={issuer.id}>{issuer.name}</option>)}
              </select>
            </label>
            {selectedIssuer && (
              <form onSubmit={(event) => { event.preventDefault(); void createPoster(new FormData(event.currentTarget)); }} className="stack">
                <label className="label">Poster title<input className="field" name="title" required maxLength={160} /></label>
                <label className="label">Deadline (optional)<input className="field" name="deadline" type="date" /></label>
                <label className="label">Official application URL<input className="field" name="url" type="url" placeholder="https://" /></label>
                <button className="button" type="submit" disabled={busy}>Create Lwazi Verified stamp</button>
              </form>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="tab-switch" role="tablist" aria-label="Issuer records">
              <button type="button" role="tab" aria-selected={tab === "posters"} onClick={() => setTab("posters")}>Posters</button>
              <button type="button" role="tab" aria-selected={tab === "alerts"} onClick={() => { setTab("alerts"); void loadAlerts(); }}><BellRing size={14} aria-hidden="true" /> Impersonation alerts</button>
            </div>
            {!issuerId && <div className="empty-state">{loading ? "Loading issuers…" : "Register or choose an issuer to see its posters and alerts."}</div>}
            {issuerId && tab === "posters" && (
              <div className="table-like">
                {posters.length === 0 ? <div className="empty-state">No posters registered for this issuer.</div> : posters.map((poster) => (
                  <article className="table-row" key={poster.id}>
                    <div><strong>{poster.title}</strong><p className="small muted">Created {new Date(poster.created * 1000).toLocaleDateString("en-ZA")}{poster.deadline ? ` · closes ${poster.deadline}` : ""}</p><p className="small">{poster.revoked ? "Stamp revoked" : "Stamp active"}</p></div>
                    {!poster.revoked && <button className="button button-danger button-small" type="button" onClick={() => void revoke(poster.id)}>Revoke</button>}
                  </article>
                ))}
              </div>
            )}
            {issuerId && tab === "alerts" && (
              <div className="stack">
                <div className="message message-warning"><strong>How to respond</strong><p>Save the report details, check whether the poster has a valid stamp, and publish a correction through your official channels. Never confront a person directly.</p></div>
                {alerts.length === 0 ? <div className="empty-state">No impersonation alerts have been returned for this issuer.</div> : alerts.map((alert) => (
                  <article className="receipt" key={alert.id}>
                    <div className="row"><ShieldAlert size={18} aria-hidden="true" /><strong>Possible impersonation</strong></div>
                    <p>{alert.snippet}</p>
                    <p className="receipt-source">Seen {new Date(alert.created * 1000).toLocaleString("en-ZA")} · Radar campaign {alert.cluster_id}</p>
                  </article>
                ))}
              </div>
            )}
          </section>

          {issued && (
            <section className="card">
              <div><p className="eyebrow">New Lwazi Verified stamp</p><h2>{issued.title}</h2></div>
              <div className="print-stamp" ref={stampRef}>
                <div className="row" style={{ justifyContent: "center" }}><BadgeCheck size={25} aria-hidden="true" /><strong>LWAZI VERIFIED</strong></div>
                {issued.deadline && <p>Closing date: {issued.deadline}</p>}
                <p className="small">Check this stamp before you apply.</p>
                <div className="qr-box" style={{ margin: "10px auto" }}>{qr ? <Image src={qr} alt={`QR code for ${issued.title}`} width={220} height={220} unoptimized /> : <span className="spinner" />}</div>
                <code>{issued.stamp_code}</code>
                <p className="tiny">{issued.verify_url}</p>
              </div>
              <div className="row wrap">
                <button className="button button-secondary" type="button" onClick={() => void downloadStamp()}><Download size={16} aria-hidden="true" /> Download PNG</button>
                <button className="button button-ghost" type="button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print A5 footer</button>
                {issued.url && <a className="button button-ghost" href={issued.url} target="_blank" rel="noopener noreferrer">Official page <ArrowUpRight size={15} aria-hidden="true" /></a>}
              </div>
              <p className="small muted">Add the complete stamp code and QR to the genuine poster footer. This demo issuer has not been independently vetted.</p>
            </section>
          )}
        </div>
      </div>

      <section className="card">
        <p className="eyebrow">Illustrative pricing</p><h2>Target prices to validate</h2>
        <div className="grid-2">
          <div className="metric"><strong>R1,500–R3,000</strong><span>Small organisation / month</span></div>
          <div className="metric"><strong>R5,000–R12,000</strong><span>Medium organisation / month</span></div>
          <div className="metric"><strong>About R3,000</strong><span>Employer campaign</span></div>
          <div className="metric"><strong>e.g. R15,000</strong><span>Sponsored cohort / month</span></div>
        </div>
        <p className="disclaimer">Illustrative target prices only. Payment never changes a Lwazi verdict.</p>
      </section>
    </section>
  );
}
