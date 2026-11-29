"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job } from "@/lib/apply/jobs";
import type { ApplyBatchTarget } from "@/lib/apply/batch";
import { normalizeApplyTarget } from "@/lib/apply/request";
import { getSupabaseClient } from "@/lib/supabase";

export interface ApplicationNotification {
  id: string;
  title: string;
  body: string;
  href: string;
  kind: string;
  created_at: string;
}

const activeStatuses = new Set<Job["status"]>(["queued", "running", "needs_you", "ready"]);

function isJobList(value: unknown): value is Job[] {
  return Array.isArray(value) && value.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const record = item as Record<string, unknown>;
    return typeof record.id === "string" &&
      typeof record.status === "string" && activeStatuses.has(record.status as Job["status"]) &&
      typeof record.msg === "string" && typeof record.step === "string" &&
      Array.isArray(record.log) && typeof record.updated === "number";
  });
}

function isNotificationList(value: unknown): value is ApplicationNotification[] {
  return Array.isArray(value) && value.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const record = item as Record<string, unknown>;
    return typeof record.id === "string" && typeof record.title === "string" &&
      typeof record.body === "string" && typeof record.href === "string" &&
      typeof record.kind === "string" && typeof record.created_at === "string";
  });
}

export function useApply() {
  const [job, setJob] = useState<Job | null>(null);
  const [open, setOpen] = useState(false);
  const [applicationJobs, setApplicationJobs] = useState<Job[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<ApplicationNotification[]>([]);
  const [notificationError, setNotificationError] = useState("");
  const [activityError, setActivityError] = useState("");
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
    const headers = authHeaders.current;
    if (!headers.Authorization) return;
    if (Date.now() - lastNotificationRefresh.current < 5000) return;
    lastNotificationRefresh.current = Date.now();
    try {
      const response = await fetch("/api/notifications", { headers });
      if (!response.ok) throw new Error("Could not load saved application notifications.");
      const rows = await response.json() as unknown;
      if (!isNotificationList(rows)) throw new Error("The notification response was invalid.");
      if (authHeaders.current.Authorization !== headers.Authorization) return;
      setUnreadNotifications(rows);
      setNotificationError("");
    } catch (error) {
      if (authHeaders.current.Authorization !== headers.Authorization) return;
      setNotificationError(error instanceof Error ? error.message : "Could not load saved application notifications.");
    }
  }, []);

  const refreshApplicationJobs = useCallback(async () => {
    const headers = authHeaders.current;
    if (!headers.Authorization) return;
    try {
      const response = await fetch("/api/apply?all=1", { headers });
      if (!response.ok) throw new Error("Could not load application statuses.");
      const rows = await response.json() as unknown;
      if (!isJobList(rows)) throw new Error("The application status response was invalid.");
      if (authHeaders.current.Authorization !== headers.Authorization) return;
      setApplicationJobs(rows);
      setActivityError("");
    } catch (error) {
      if (authHeaders.current.Authorization !== headers.Authorization) return;
      setActivityError(error instanceof Error ? error.message : "Could not load application statuses.");
    }
  }, []);

  const acknowledgeNotification = useCallback(async (id: string) => {
    try {
      const headers = authHeaders.current;
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error("Could not mark this notification as read.");
      if (authHeaders.current.Authorization !== headers.Authorization) return;
      setUnreadNotifications((current) => current.filter((notification) => notification.id !== id));
      setNotificationError("");
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : "Could not mark this notification as read.");
    }
  }, []);

  const startPolling = useCallback((id: string, quiet = false) => {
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
        if (!quiet && (next.status === "needs_you" || next.status === "ready" || next.status === "error")) {
          void refreshNotifications();
          const notificationKey = `${next.status}:${next.step}:${next.msg}:${next.updated}`;
          if (notifiedStatus.current !== notificationKey) {
            notifiedStatus.current = notificationKey;
            if ("Notification" in window && Notification.permission === "granted") {
              new Notification(next.status === "ready" ? "Application ready for review" : "Action needed: Lwazi application", { body: next.msg });
            }
            if (next.status === "needs_you" || next.status === "error") playAlert();
            document.title = "Action needed: " + (originalTitle.current || document.title);
            const live = document.getElementById("live");
            if (live) live.textContent = next.msg;
          }
        }
        if (!quiet && next.status === "running" && originalTitle.current) document.title = originalTitle.current;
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
    let activityTimer: number | null = null;
    const client = getSupabaseClient();
    if (!client) return;
    const startActivityRefresh = () => {
      if (activityTimer !== null) return;
      void refreshApplicationJobs();
      void refreshNotifications();
      activityTimer = window.setInterval(() => {
        void refreshApplicationJobs();
        void refreshNotifications();
      }, 2000);
    };
    const authSubscription = client.auth.onAuthStateChange((_event, session) => {
      authHeaders.current = session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
      if (session) {
        if (activityTimer === null) startActivityRefresh();
        else {
          void refreshApplicationJobs();
          void refreshNotifications();
        }
        return;
      }
      if (activityTimer !== null) window.clearInterval(activityTimer);
      activityTimer = null;
      stopPolling();
      setJob(null);
      setApplicationJobs([]);
      setUnreadNotifications([]);
      setOpen(false);
      setActivityError("");
      setNotificationError("");
    }).data.subscription;
    const restore = async () => {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) return;
      authHeaders.current = { Authorization: `Bearer ${token}` };
      originalTitle.current = document.title;
      startActivityRefresh();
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
      authSubscription.unsubscribe();
      if (activityTimer !== null) window.clearInterval(activityTimer);
      stopPolling();
      void alertAudio.current?.close().catch(() => undefined);
      alertAudio.current = null;
    };
  }, [refreshApplicationJobs, refreshNotifications, startPolling, stopPolling]);

  const start = useCallback(async (
    url: string,
    recipeId?: string,
    details?: Pick<ApplyBatchTarget, "title" | "organization">,
    options?: { quiet?: boolean },
  ): Promise<{ jobId: string } | { mobile: true; url: string } | { error: string }> => {
    if (!url) return { error: "A valid application link is required." };
    const target = normalizeApplyTarget(url, window.location.origin, recipeId);
    if (!target) {
      setOpen(true);
      setJob({ id: "", status: "error", msg: "The application link is invalid or unsupported.", step: "Could not start", log: [], updated: Date.now() });
      return { error: "The application link is invalid or unsupported." };
    }
    if (window.matchMedia("(pointer:coarse)").matches || window.innerWidth < 1100) return { mobile: true, url: target.url };

    stopPolling();
    if (!options?.quiet && "Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission().catch(() => undefined);
    }
    try {
      const AudioContextConstructor = window.AudioContext;
      if (!options?.quiet && AudioContextConstructor) {
        alertAudio.current ??= new AudioContextConstructor();
        void alertAudio.current.resume().catch(() => undefined);
      }
    } catch {
      // The alert sound is optional on browsers without Web Audio support.
    }
    setOpen(!options?.quiet);
    setJob(null);
    notifiedStatus.current = null;
    try {
      const client = getSupabaseClient();
      const token = client ? (await client.auth.getSession()).data.session?.access_token : undefined;
      if (!token) {
        setOpen(true);
        setJob({ id: "", status: "error", msg: "Sign in to start a private application session.", step: "Sign in required", log: [], updated: Date.now() });
        return { error: "Sign in to start a private application session." };
      }
      originalTitle.current = document.title;
      const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
      authHeaders.current = { Authorization: `Bearer ${token}` };
      const response = await fetch("/api/apply", {
        method: "POST",
        headers,
        body: JSON.stringify({ ...target, ...details, backgroundBatch: options?.quiet === true }),
      });
      if (response.status === 501) return { mobile: true, url: target.url };
      if (!response.ok) {
        const result: unknown = await response.json().catch(() => null);
        const message = typeof result === "object" && result !== null && "error" in result &&
          typeof result.error === "string"
          ? result.error
          : `The application could not start (HTTP ${response.status}).`;
        setOpen(true);
        setJob({ id: "", status: "error", msg: message, step: "Could not start", log: [], updated: Date.now() });
        return { error: message };
      }
      const { id } = await response.json() as { id: string };

      startPolling(id, options?.quiet);
      return { jobId: id };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not start the application session.";
      setJob({
        id: "",
        status: "error",
        msg: message,
        step: "Could not start",
        log: [],
        updated: Date.now(),
      });
      return { error: message };
    }
  }, [startPolling, stopPolling]);

  const releaseForNextApplication = useCallback(async (id: string) => {
    const response = await fetch(`/api/apply?id=${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: authHeaders.current,
    });
    if (!response.ok) {
      const result: unknown = await response.json().catch(() => null);
      const message = typeof result === "object" && result !== null && "error" in result &&
        typeof result.error === "string"
        ? result.error
        : "Could not close the reviewed browser session.";
      throw new Error(message);
    }
  }, []);

  const cancel = async (id = job?.id) => {
    if (!id) return;
    try {
      const response = await fetch(`/api/apply?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders.current });
      if (!response.ok) throw new Error("Could not cancel this application session.");
      setApplicationJobs((current) => current.filter((application) => application.id !== id));
      if (job?.id === id) {
        setJob({ ...job, status: "cancelled", msg: "Cancelled by user.", step: "Cancelled", updated: Date.now() });
        stopPolling();
      }
    } catch {
      setActivityError("The cancellation request could not reach Lwazi. The browser may still be running.");
    }
  };

  return {
    job,
    open,
    setOpen,
    start,
    cancel,
    releaseForNextApplication,
    applicationJobs,
    unreadNotifications,
    notificationError,
    activityError,
    acknowledgeNotification,
  };
}
