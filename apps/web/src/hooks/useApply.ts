"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job } from "@/lib/apply/jobs";
import { getSupabaseClient } from "@/lib/supabase";

export function useApply() {
  const [job, setJob] = useState<Job | null>(null);
  const [open, setOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState<{ id: string }[]>([]);
  const [notificationError, setNotificationError] = useState("");
  const timer = useRef<number | null>(null);
  const originalTitle = useRef("");
  const authHeaders = useRef<Record<string, string>>({});
  const notifiedStatus = useRef<string | null>(null);
  const alertAudio = useRef<AudioContext | null>(null);
  const lastNotificationRefresh = useRef(0);

  const stopPolling = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }, []);

  const playAlert = useCallback(() => {
    try {
      const context = alertAudio.current;
      if (!context || context.state !== "running" || document.visibilityState !== "visible") return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.14, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.32);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.34);
    } catch {
      // Audio is an enhancement; the in-app and browser alerts remain available.
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (Date.now() - lastNotificationRefresh.current < 5000) return;
    lastNotificationRefresh.current = Date.now();
    try {
      const response = await fetch("/api/notifications", { headers: authHeaders.current });
      if (!response.ok) throw new Error("Could not load saved application notifications.");
      const rows = await response.json() as { id: string }[];
      setUnreadNotifications(Array.isArray(rows) ? rows : []);
      setNotificationError("");
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : "Could not load saved application notifications.");
    }
  }, []);

  const acknowledgeNotifications = useCallback(async () => {
    const pending = unreadNotifications;
    if (!pending.length) return;
    try {
      const responses = await Promise.all(pending.map(({ id }) =>
        fetch("/api/notifications", {
          method: "PATCH",
          headers: { ...authHeaders.current, "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        }),
      ));
      if (responses.some((response) => !response.ok)) throw new Error();
      setUnreadNotifications([]);
      setNotificationError("");
    } catch {
      setNotificationError("Could not mark all application notifications as read.");
    }
  }, [unreadNotifications]);

  const startPolling = useCallback((id: string) => {
    stopPolling();
    let active = false;
    const poll = async () => {
      if (active) return;
      active = true;
      try {
        const result = await fetch(`/api/apply?id=${encodeURIComponent(id)}`, { headers: authHeaders.current });
        if (!result.ok) {
          setJob({ id, status: "error", msg: "Could not read the private application session.", step: "Connection lost", log: [], updated: Date.now() });
          stopPolling();
          return;
        }
        const next = await result.json() as Job;
        setJob(next);
        if (next.status === "needs_you" || next.status === "ready") {
          void refreshNotifications();
          const notificationKey = `${next.status}:${next.step}:${next.msg}:${next.updated}`;
          if (notifiedStatus.current !== notificationKey) {
            notifiedStatus.current = notificationKey;
            if ("Notification" in window && Notification.permission === "granted") {
              new Notification(next.status === "needs_you" ? "Action needed — Lwazi application" : "Application ready for review", { body: next.msg });
            }
            if (next.status === "needs_you") playAlert();
            document.title = "Action needed — " + (originalTitle.current || document.title);
            const live = document.getElementById("live");
            if (live) live.textContent = next.msg;
          }
        }
        if (next.status === "running" && originalTitle.current) document.title = originalTitle.current;
        if (
          ["ready", "error", "cancelled"].includes(next.status) ||
          (next.status === "needs_you" && /(?:Documents|Required fields).*need attention/i.test(next.step))
        ) stopPolling();
        if (next.status === "ready") document.title = originalTitle.current || document.title;
      } catch {
        setJob({ id, status: "error", msg: "The connection to the application session was lost.", step: "Connection lost", log: [], updated: Date.now() });
        stopPolling();
      } finally {
        active = false;
      }
    };
    void poll();
    timer.current = window.setInterval(() => void poll(), 700);
  }, [playAlert, refreshNotifications, stopPolling]);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      const client = getSupabaseClient();
      if (!client) return;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) return;
      authHeaders.current = { Authorization: `Bearer ${token}` };
      originalTitle.current = document.title;
      void refreshNotifications();
      const applicationId = new URLSearchParams(window.location.search).get("application");
      const path = applicationId
        ? `/api/apply?id=${encodeURIComponent(applicationId)}`
        : "/api/apply";
      const response = await fetch(path, { headers: authHeaders.current });
      if (!response.ok) throw new Error("Could not restore the application session.");
      const saved = await response.json() as Job | null;
      if (!mounted || !saved?.id || !["queued", "running", "needs_you", "ready"].includes(saved.status)) return;
      setJob(saved);
      if (saved.status === "queued" || saved.status === "running") {
        setOpen(true);
      } else {
        notifiedStatus.current = `${saved.status}:${saved.step}:${saved.msg}:${saved.updated}`;
      }
      if (saved.status !== "ready" && !(saved.status === "needs_you" && /(?:Documents|Required fields).*need attention/i.test(saved.step))) {
        startPolling(saved.id);
      }
    };
    void restore().catch(() => {
      if (mounted) setJob({ id: "", status: "error", msg: "Could not restore the saved application session.", step: "Session recovery", log: [], updated: Date.now() });
    });
    return () => {
      mounted = false;
      stopPolling();
      void alertAudio.current?.close().catch(() => undefined);
      alertAudio.current = null;
    };
  }, [refreshNotifications, startPolling, stopPolling]);

  const start = useCallback(async (url: string, recipeId?: string) => {
    if (!url) return;
    if (window.matchMedia("(pointer:coarse)").matches || window.innerWidth < 1100) return { mobile: true, url };

    stopPolling();
    if ("Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission().catch(() => undefined);
    }
    try {
      const AudioContextConstructor = window.AudioContext;
      if (AudioContextConstructor) {
        alertAudio.current ??= new AudioContextConstructor();
        void alertAudio.current.resume().catch(() => undefined);
      }
    } catch {
      // The alert sound is optional on browsers without Web Audio support.
    }
    setOpen(true);
    setJob(null);
    notifiedStatus.current = null;
    try {
      const client = getSupabaseClient();
      const token = client ? (await client.auth.getSession()).data.session?.access_token : undefined;
      if (!token) {
        setJob({ id: "", status: "error", msg: "Sign in to start a private application session.", step: "Sign in required", log: [], updated: Date.now() });
        return;
      }
      originalTitle.current = document.title;
      const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
      authHeaders.current = { Authorization: `Bearer ${token}` };
      const response = await fetch("/api/apply", {
        method: "POST",
        headers,
        body: JSON.stringify({ url, recipeId }),
      });
      if (response.status === 501) return { mobile: true, url };
      if (!response.ok) {
        setJob({ id: "", status: "error", msg: (await response.text()).slice(0, 500), step: "Could not start", log: [], updated: Date.now() });
        return;
      }
      const { id } = await response.json() as { id: string };

      startPolling(id);
    } catch (error) {
      setJob({
        id: "",
        status: "error",
        msg: error instanceof Error ? error.message : "Could not start the application session.",
        step: "Could not start",
        log: [],
        updated: Date.now(),
      });
    }
  }, [startPolling, stopPolling]);

  const cancel = async () => {
    if (!job) return;
    try {
      await fetch(`/api/apply?id=${encodeURIComponent(job.id)}`, { method: "DELETE", headers: authHeaders.current });
    } catch {
      setJob({ ...job, msg: "The cancellation request could not reach Lwazi. The browser may still be running." });
    } finally {
      stopPolling();
    }
  };

  return { job, open, setOpen, start, cancel, unreadNotifications, notificationError, acknowledgeNotifications };
}
