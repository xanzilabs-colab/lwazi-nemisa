"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useVulaStore } from "@/lib/store";
import type { Health } from "@/lib/types";

export function StatusChips() {
  const { settings, setSettings } = useVulaStore();
  const [online, setOnline] = useState(true);
  const [health, setHealth] = useState<Health | null>(null);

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
    let active = true;
    const check = () => {
      void api.health().then((result) => {
        if (active) setHealth(result);
      }).catch(() => {
        if (active) setHealth(null);
      });
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [settings.apiBase]);

  return (
    <div className="status-area" aria-label="Lwazi status">
      <span className={`status-chip${online ? " is-online" : " is-offline"}`}>
        {online ? <Cloud size={14} aria-hidden="true" /> : <CloudOff size={14} aria-hidden="true" />}
        {online ? "Online" : "Offline"}
      </span>
      <span className="status-chip api-status" title={health ? "API reachable" : "API not reachable"}>
        <ShieldCheck size={14} aria-hidden="true" />
        {health ? "API ready" : "API unavailable"}
      </span>
      {health && (
        <>
          <span className="status-chip health-detail">Gemini {health.gemini ? "on" : "off"}</span>
          <span className="status-chip health-detail">Translation {health.translation ? "on" : "off"}</span>
          <span className="status-chip health-detail">Model {health.scam_model_loaded ? "ready" : "off"}</span>
        </>
      )}
      <button
        className={`mode-toggle${settings.gradeMode ? " mode-on" : ""}`}
        type="button"
        role="switch"
        aria-checked={settings.gradeMode}
        onClick={() => setSettings({ gradeMode: !settings.gradeMode })}
      >
        <span className="toggle-dot" aria-hidden="true" />
        <span>Grade 10–11 mode</span>
      </button>
    </div>
  );
}
