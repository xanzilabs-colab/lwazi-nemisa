"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Activity, CircleAlert, RotateCcw, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useVulaStore } from "@/lib/store";
import type { RadarCluster, RadarStats } from "@/lib/types";

export default function RadarPage() {
  const { settings } = useVulaStore();
  const [clusters, setClusters] = useState<RadarCluster[]>([]);
  const [stats, setStats] = useState<RadarStats | null>(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [workingId, setWorkingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [feed, nextStats] = await Promise.all([api.radarFeed(), api.radarStats()]);
        if (!active) return;
        setClusters(feed);
        setStats(nextStats);
        setLastUpdated(Date.now());
        setError("");
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Radar could not be reached.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2_000);
    void QRCode.toDataURL(`${window.location.origin}/check/`, { width: 220, margin: 1, color: { dark: "#0E1B3D", light: "#FFFFFF" } })
      .then(setQr)
      .catch(() => setError("The Radar QR code could not be generated."));
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const confirm = async (clusterId: number) => {
    setWorkingId(clusterId);
    setNotice("");
    try {
      await api.confirmRadar(clusterId, "Lwazi admin");
      setNotice("Campaign marked confirmed. New matching checks can now use this signal.");
      const feed = await api.radarFeed();
      setClusters(feed);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not confirm this campaign.");
    } finally {
      setWorkingId(null);
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset the Lwazi Radar demo data? This affects the AI service for everyone using it.")) return;
    setError("");
    try {
      await api.resetRadar();
      setClusters([]);
      setStats({ checks: 0, campaigns: 0, repeat_campaigns: 0, posters_in_repeats: 0, languages: [] });
      setNotice("Radar demo data reset.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not reset Radar.");
    }
  };

  return (
    <section className="stack">
      <header className="console-hero">
        <div><p className="eyebrow">Lwazi · community safety</p><h1>Live Radar</h1><p>Anonymous, combined patterns from posters checked by Lwazi. It shows repeated wording and safety signals, not individual learners.</p></div>
        <div className="row"><span className="live-dot" /> Live updates every 2 seconds</div>
      </header>
      {error && <div className="message message-error" role="alert">{error}</div>}
      {notice && <div className="message message-success" role="status">{notice}</div>}
      {lastUpdated && <p className="small muted">Last updated {new Date(lastUpdated).toLocaleTimeString("en-ZA")}</p>}

      <div className="grid-3">
        {[
          ["Posters checked", stats?.checks],
          ["Campaigns", stats?.campaigns],
          ["Repeat campaigns", stats?.repeat_campaigns],
        ].map(([label, count]) => (
          <div className="metric" key={label as string}><strong>{typeof count === "number" ? count.toLocaleString("en-ZA") : "TBC"}</strong><span>{label}</span></div>
        ))}
      </div>
      <section className="card">
        <div className="row row-between wrap"><div><p className="eyebrow">Audience link</p><h2>Check a poster with Lwazi</h2><p className="small">Scan this code to open the checker on a phone.</p></div>{qr && <div className="qr-box"><Image src={qr} alt="QR code linking to Lwazi Check" width={220} height={220} unoptimized /></div>}</div>
        <div className="row wrap"><span className="pill">Repeat posters: {stats?.posters_in_repeats ?? "TBC"}</span><span className="pill">Languages: {stats?.languages.length ? stats.languages.join(", ") : "TBC"}</span></div>
      </section>

      <div className="row row-between wrap"><h2 className="section-title">Campaign patterns</h2><span className="pill"><Activity size={14} aria-hidden="true" /> {clusters.length} returned by Radar</span></div>
      {clusters.length === 0 ? (
        <div className="empty-state">{error ? "Radar data is unavailable until the AI service responds." : "No campaign patterns have been returned yet. No sample statistics are shown."}</div>
      ) : (
        <div className="grid-campaigns">
          {clusters.map((cluster) => {
            const repeatedAndFlagged = cluster.count > 1 && cluster.flagged_share >= 0.5;
            return (
              <article className={`campaign-card${repeatedAndFlagged ? " campaign-repeated" : ""}`} key={cluster.id}>
                {cluster.confirmed && <span className="confirmed-ribbon">Confirmed scam</span>}
                <div className="row row-between"><span className="pill">{cluster.count} {cluster.count === 1 ? "check" : "checks"}</span>{cluster.seed && <span className="pill">Demo seed</span>}</div>
                <p className="small">{cluster.sample}</p>
                <div className="row wrap">{cluster.top_flags.map((flag) => <span className="pill v-suspicious" key={flag}>{flag.replace(/^flag/, "").replace(/([a-z])([A-Z])/g, "$1 $2")}</span>)}</div>
                <div className="row wrap"><span className="pill">Languages: {cluster.languages.join(", ") || "Not recorded"}</span><span className="pill">{cluster.linked_by_contact} linked by same contact</span></div>
                <p className="small muted">Last seen: {new Date(cluster.last_seen * 1000).toLocaleString("en-ZA")}</p>
                {!cluster.confirmed && settings.adminToken && (
                  <button className="button button-danger button-small" type="button" disabled={workingId === cluster.id} onClick={() => void confirm(cluster.id)}>
                    <CircleAlert size={16} aria-hidden="true" /> {workingId === cluster.id ? "Confirming…" : "Confirm as scam"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
      <section className="card admin-box">
        <div className="row"><ShieldCheck size={18} aria-hidden="true" /><h2>Admin controls</h2></div>
        {settings.adminToken ? <button className="button button-ghost" type="button" onClick={() => void reset()}><RotateCcw size={16} aria-hidden="true" /> Reset demo</button> : <p className="small muted">Enter the admin token in Settings to show confirm and reset controls.</p>}
      </section>
      <p className="disclaimer">Radar data is aggregated and can be incomplete. A repeated pattern is not proof about a person.</p>
    </section>
  );
}
