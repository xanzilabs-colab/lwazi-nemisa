"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

interface ReadinessState {
  ready: boolean;
  missing: string[];
  available: boolean;
  loading: boolean;
  error: string;
}

const INITIAL: ReadinessState = { ready: false, missing: [], available: false, loading: true, error: "" };

export function useApplyReadiness(): ReadinessState {
  const [state, setState] = useState(INITIAL);

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    const load = async () => {
      if (!client) {
        if (active) setState({ ready: false, missing: ["sign in"], available: false, loading: false, error: "" });
        return;
      }
      try {
        const { data, error } = await client.auth.getSession();
        if (error) throw new Error(error.message);
        const token = data.session?.access_token;
        if (!token) {
          if (active) setState({ ready: false, missing: ["sign in"], available: false, loading: false, error: "" });
          return;
        }
        const response = await fetch("/api/apply/readiness", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const result: unknown = await response.json();
        if (!response.ok) {
          const message = typeof result === "object" && result !== null && "error" in result &&
            typeof result.error === "string" ? result.error : "Could not check your application readiness.";
          throw new Error(message);
        }
        if (typeof result !== "object" || result === null || !("ready" in result) ||
            typeof result.ready !== "boolean" || !("missing" in result) ||
            !Array.isArray(result.missing) || !result.missing.every((item) => typeof item === "string") ||
            !("available" in result) || typeof result.available !== "boolean") {
          throw new Error("Lwazi returned an invalid application-readiness result.");
        }
        const availabilityMessage = "availabilityMessage" in result && typeof result.availabilityMessage === "string"
          ? result.availabilityMessage
          : "";
        const desktopAvailable = !window.matchMedia("(pointer:coarse)").matches && window.innerWidth >= 1100;
        const available = result.available && desktopAvailable;
        if (active) setState({
          ready: result.ready && available,
          missing: result.missing,
          available,
          loading: false,
          error: result.available && !desktopAvailable
            ? "Automated Apply currently requires the configured desktop browser."
            : availabilityMessage,
        });
      } catch (error) {
        if (active) setState({
          ready: false,
          missing: [],
          available: false,
          loading: false,
          error: error instanceof Error ? error.message : "Could not check your application readiness.",
        });
      }
    };

    void load();
    const subscription = client?.auth.onAuthStateChange(() => void load()).data.subscription;
    let resizeTimer: number | undefined;
    const handleResize = () => {
      if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => void load(), 300);
    };
    window.addEventListener("focus", load);
    window.addEventListener("resize", handleResize);
    return () => {
      active = false;
      subscription?.unsubscribe();
      window.removeEventListener("focus", load);
      window.removeEventListener("resize", handleResize);
      if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
    };
  }, []);

  return state;
}
