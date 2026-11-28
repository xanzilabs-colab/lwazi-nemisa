"use client";

import { useEffect, useRef } from "react";
import type { PropsWithChildren } from "react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { readAppData, writeAppData } from "@/lib/storage";
import { getAppData, useVulaStore } from "@/lib/store";
import { normalizeListingIds, normalizeListingProgress } from "@/lib/opportunities";
import type { AppData, ApplicationProfile, SavedCheck, SavedChecklist } from "@/lib/types";

interface ProfileRow {
  marks: Record<string, number>;
  province: string | null;
  household_income: number | null;
  documents_ready: string[];
  goals: { goals: string[]; where: "za" | "africa" | "abroad"; countries: string[] };
  application_profile: Record<string, unknown>;
  progress: Record<string, number>;
}

interface CheckRow {
  client_id: string;
  verdict: SavedCheck["verdict"];
  scrubbed_snippet: string;
  title: string;
  opportunity_type: string | null;
  created_at: string;
}

interface ChecklistRow {
  id: string;
  title: string;
  kind: SavedChecklist["kind"];
  organization: string;
  deadline: string | null;
  items: SavedChecklist["items"];
  verdict: SavedChecklist["verdict"] | null;
  official_url: string | null;
  created_at: string;
  remind_at: string | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not sync Lwazi data.";
}

async function loadCloudData(userId: string): Promise<AppData | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const [profileResult, checksResult, checklistsResult, remindersResult] = await Promise.all([
    client.from("profiles").select("marks,province,household_income,documents_ready,goals,application_profile,progress").eq("user_id", userId).maybeSingle(),
    client.from("check_history").select("client_id,verdict,scrubbed_snippet,title,opportunity_type,created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    client.from("checklists").select("id,title,kind,organization,deadline,items,verdict,official_url,created_at").eq("user_id", userId).order("updated_at", { ascending: false }),
    client.from("reminders").select("checklist_id,remind_at").eq("user_id", userId),
  ]);
  for (const result of [profileResult, checksResult, checklistsResult, remindersResult]) {
    if (result.error) throw new Error(result.error.message);
  }

  const profile = profileResult.data as ProfileRow | null;
  const reminders = new Map(
    (remindersResult.data ?? []).map((row) => [row.checklist_id as string, row.remind_at as string]),
  );
  const checklists = ((checklistsResult.data ?? []) as ChecklistRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    organization: row.organization,
    deadline: row.deadline,
    items: row.items,
    verdict: row.verdict ?? undefined,
    officialUrl: row.official_url ?? undefined,
    createdAt: row.created_at,
    remindAt: reminders.get(row.id),
  }));
  const checkHistory = ((checksResult.data ?? []) as CheckRow[]).map((row) => ({
    id: row.client_id,
    verdict: row.verdict,
    snippet: row.scrubbed_snippet,
    title: row.title,
    opportunityType: row.opportunity_type ?? "other",
    checkedAt: row.created_at,
  }));

  return {
    profile: profile
      ? {
          marks: profile.marks,
          province: profile.province ?? undefined,
          household_income: profile.household_income ?? undefined,
          documents_ready: profile.documents_ready,
          goals: profile.goals,
          application_profile: profile.application_profile as ApplicationProfile,
          progress: normalizeListingProgress(profile.progress),
        }
      : { marks: {}, documents_ready: [] },
    checklists,
    checkHistory,
  };
}

async function syncCloudData(userId: string, data: AppData): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const state = useVulaStore.getState();
  const results = await Promise.all([
    client.from("profiles").upsert(
      {
        user_id: userId,
        marks: data.profile.marks ?? {},
        province: data.profile.province ?? null,
        household_income: data.profile.household_income ?? null,
        documents_ready: data.profile.documents_ready ?? [],
        goals: state.goals,
        application_profile: state.ap,
        progress: state.prog,
      },
      { onConflict: "user_id" },
    ),
    client.from("check_history").upsert(
      data.checkHistory.map((check) => ({
        user_id: userId,
        client_id: check.id,
        verdict: check.verdict,
        scrubbed_snippet: check.snippet,
        title: check.title,
        opportunity_type: check.opportunityType,
        created_at: check.checkedAt,
      })),
      { onConflict: "user_id,client_id" },
    ),
    client.from("checklists").upsert(
      data.checklists.map((checklist) => ({
        id: checklist.id,
        user_id: userId,
        title: checklist.title,
        kind: checklist.kind,
        organization: checklist.organization,
        deadline: checklist.deadline,
        items: checklist.items,
        verdict: checklist.verdict ?? null,
        official_url: checklist.officialUrl ?? null,
      })),
      { onConflict: "id" },
    ),
  ]);
  for (const result of results) {
    if (result.error) throw new Error(result.error.message);
  }

  const reminderDelete = await client.from("reminders").delete().eq("user_id", userId);
  if (reminderDelete.error) throw new Error(reminderDelete.error.message);
  const reminders = data.checklists
    .filter((checklist) => checklist.remindAt)
    .map((checklist) => ({
      user_id: userId,
      checklist_id: checklist.id,
      remind_at: checklist.remindAt,
    }));
  if (reminders.length > 0) {
    const result = await client.from("reminders").upsert(reminders, { onConflict: "user_id,checklist_id" });
    if (result.error) throw new Error(result.error.message);
  }

  const [storedChecks, storedChecklists] = await Promise.all([
    client.from("check_history").select("id,client_id").eq("user_id", userId),
    client.from("checklists").select("id").eq("user_id", userId),
  ]);
  if (storedChecks.error) throw new Error(storedChecks.error.message);
  if (storedChecklists.error) throw new Error(storedChecklists.error.message);
  const keepCheckIds = new Set(data.checkHistory.map((check) => check.id));
  const staleChecks = (storedChecks.data ?? [])
    .filter((row) => !keepCheckIds.has(row.client_id as string))
    .map((row) => row.id as string);
  if (staleChecks.length) {
    const result = await client.from("check_history").delete().eq("user_id", userId).in("id", staleChecks);
    if (result.error) throw new Error(result.error.message);
  }
  const keepChecklistIds = new Set(data.checklists.map((checklist) => checklist.id));
  const staleChecklistIds = (storedChecklists.data ?? [])
    .map((row) => row.id as string)
    .filter((id) => !keepChecklistIds.has(id));
  if (staleChecklistIds.length) {
    const result = await client.from("checklists").delete().eq("user_id", userId).in("id", staleChecklistIds);
    if (result.error) throw new Error(result.error.message);
  }
}

function combineData(local: AppData | undefined, cloud: AppData): AppData {
  if (!local) return cloud;
  const merge = <T extends { id: string }>(first: T[], second: T[]) => {
    const byId = new Map(second.map((row) => [row.id, row]));
    for (const row of first) byId.set(row.id, row);
    return [...byId.values()];
  };
  return {
    profile: Object.keys(local.profile.marks ?? {}).length ? local.profile : cloud.profile,
    checklists: merge(local.checklists, cloud.checklists),
    checkHistory: merge(local.checkHistory, cloud.checkHistory),
  };
}

export function ClientProviders({ children }: PropsWithChildren) {
  const ready = useRef(false);
  const userId = useRef<string | null>(null);
  const textSize = useVulaStore((state) => state.ts);
  const highContrast = useVulaStore((state) => state.hc);
  const reduceMotion = useVulaStore((state) => state.rm);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.lwaziTextSize = String(Math.max(0, Math.min(2, textSize)));
    root.classList.toggle("lwazi-high-contrast", highContrast);
    root.classList.toggle("lwazi-reduce-motion", reduceMotion);
  }, [textSize, highContrast, reduceMotion]);

  useEffect(() => {
    let active = true;
    const store = useVulaStore;
    const supabase = getSupabaseClient();

    const initialize = async () => {
      try {
        if (typeof window !== "undefined") {
          try {
            const legacy = JSON.parse(localStorage.getItem("lwazi") ?? "{}") as Record<string, unknown>;
            store.getState().setLegacy({
              saved: Array.isArray(legacy.saved) ? normalizeListingIds(legacy.saved as string[]) : [],
              prog: normalizeListingProgress((legacy.prog as Record<string, number>) ?? {}),
              done: Array.isArray(legacy.done) ? normalizeListingIds(legacy.done as string[]) : [],
              docs: (legacy.docs as Record<string, boolean[]>) ?? {},
              saver: typeof legacy.saver === "boolean" ? legacy.saver : false,
              lang: typeof legacy.lang === "string" ? legacy.lang : "en",
              ts: typeof legacy.ts === "number" ? legacy.ts : 0,
              hc: typeof legacy.hc === "boolean" ? legacy.hc : false,
              rm: typeof legacy.rm === "boolean" ? legacy.rm : false,
              subj: Array.isArray(legacy.subj) ? legacy.subj as { n: string; m: string }[] : [],
              flds: Array.isArray(legacy.flds) ? legacy.flds as string[] : [],
            });
            const storedSettings = JSON.parse(localStorage.getItem("vula-settings-v1") ?? "{}") as Record<string, unknown>;
            store.getState().setSettings({
              apiBase: typeof storedSettings.apiBase === "string" ? storedSettings.apiBase : "",
              adminToken: typeof storedSettings.adminToken === "string" ? storedSettings.adminToken : "",
              gradeMode: typeof storedSettings.gradeMode === "boolean" ? storedSettings.gradeMode : false,
              language: typeof storedSettings.language === "string" ? storedSettings.language : "en",
            });
          } catch {
            // Leave the server-safe defaults in place when legacy storage is invalid.
          }
        }
        const local = await readAppData();
        if (!active) return;
        if (local) store.getState().replaceAppData(local);
        store.getState().setHydrated(true);

        if (!supabase) {
          ready.current = true;
          return;
        }

        const sessionResult = await supabase.auth.getSession();
        if (sessionResult.error) throw new Error(sessionResult.error.message);
        const session = sessionResult.data.session;
        if (!session) {
          ready.current = true;
          store.getState().setSyncError(null);
          return;
        }
        userId.current = session.user.id;

        const cloud = await loadCloudData(session.user.id);
        if (!active) return;
        if (cloud) {
          store.getState().replaceAppData(combineData(local, cloud));
          store.getState().setLegacy({
            goals: cloud.profile.goals ?? { goals: [], where: "za", countries: [] },
            ap: cloud.profile.application_profile ?? {},
            prog: normalizeListingProgress(cloud.profile.progress ?? {}),
          });
        }
        ready.current = true;
        await syncCloudData(session.user.id, getAppData());
        store.getState().setSyncError(null);
      } catch (error) {
        if (active) {
          ready.current = true;
          store.getState().setSyncError(messageOf(error));
        }
      }
    };

    void initialize();

    const authSubscription = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        userId.current = null;
        store.getState().setSyncError(null);
        return;
      }
      userId.current = session.user.id;
      void syncCloudData(session.user.id, getAppData()).catch((error: unknown) =>
        store.getState().setSyncError(messageOf(error)),
      );
    }).data.subscription;

    const unsubscribe = store.subscribe((state, previous) => {
      if (
        !ready.current ||
        (state.profile === previous.profile &&
          state.checklists === previous.checklists &&
          state.checkHistory === previous.checkHistory &&
          state.goals === previous.goals &&
          state.ap === previous.ap &&
          state.prog === previous.prog)
      ) {
        return;
      }
      const data: AppData = {
        profile: state.profile,
        checklists: state.checklists,
        checkHistory: state.checkHistory,
      };
      void writeAppData(data)
        .then(async () => {
          if (supabase && userId.current) await syncCloudData(userId.current, data);
          store.getState().setSyncError(null);
        })
        .catch((error: unknown) => store.getState().setSyncError(messageOf(error)));
    });

    return () => {
      active = false;
      unsubscribe();
      authSubscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      useVulaStore.getState().setSyncError("Offline app shell could not be cached on this device.");
    });
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured()) return;
    useVulaStore.getState().setSyncError(null);
  }, []);

  return children;
}
