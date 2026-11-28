"use client";

import { create } from "zustand";
import type { AppData, ApplicationProfile, Profile, SavedCheck, SavedChecklist } from "./types";

export interface Settings {
  apiBase: string;
  adminToken: string;
  gradeMode: boolean;
  language: string;
}

interface VulaState extends AppData {
  settings: Settings;
  hydrated: boolean;
  syncError: string | null;
  goals: { goals: string[]; where: "za" | "africa" | "abroad"; countries: string[] };
  ap: ApplicationProfile;
  custom: unknown[];
  saved: string[];
  prog: Record<string, number>;
  done: string[];
  docs: Record<string, boolean[]>;
  saver: boolean;
  lang: string;
  ts: number;
  hc: boolean;
  rm: boolean;
  subj: { n: string; m: string }[];
  flds: string[];
  setProfile: (profile: Profile) => void;
  setGoals: (goals: VulaState["goals"]) => void;
  setApplicationProfile: (ap: ApplicationProfile) => void;
  setLegacy: (updates: Partial<VulaState>) => void;
  addChecklist: (checklist: SavedChecklist) => void;
  updateChecklistItem: (checklistId: string, itemId: string, done: boolean) => void;
  updateChecklist: (checklistId: string, updates: Partial<SavedChecklist>) => void;
  removeChecklist: (checklistId: string) => void;
  addCheck: (check: SavedCheck) => void;
  setSettings: (settings: Partial<Settings>) => void;
  setHydrated: (hydrated: boolean) => void;
  setSyncError: (message: string | null) => void;
  replaceAppData: (data: AppData) => void;
}

const SETTINGS_KEY = "vula-settings-v1";

function readSettings(): Settings {
  return { apiBase: "", adminToken: "", gradeMode: false, language: "en" };
}

function persistLegacy(state: VulaState) {
  if (typeof window === "undefined") return;
  localStorage.setItem("lwazi", JSON.stringify({
    saved: state.saved,
    prog: state.prog,
    done: state.done,
    docs: state.docs,
    saver: state.saver,
    lang: state.lang,
    ts: state.ts,
    hc: state.hc,
    rm: state.rm,
    subj: state.subj,
    flds: state.flds,
    pf: state.profile,
    goals: state.goals,
    ap: state.ap,
    custom: state.custom,
  }));
}

export const useVulaStore = create<VulaState>((set) => ({
  profile: { marks: {}, documents_ready: [] },
  checklists: [],
  checkHistory: [],
  goals: { goals: [], where: "za", countries: [] },
  ap: {},
  custom: [],
  saved: [],
  prog: {},
  done: [],
  docs: {},
  saver: false,
  lang: "en",
  ts: 0,
  hc: false,
  rm: false,
  subj: [
    { n: "Mathematics", m: "" },
    { n: "English (Home Language)", m: "" },
    { n: "Physical Sciences", m: "" },
    { n: "Life Orientation", m: "" },
    { n: "", m: "" },
    { n: "", m: "" },
    { n: "", m: "" },
  ],
  flds: [],
  settings: readSettings(),
  hydrated: false,
  syncError: null,
  setProfile: (profile) => set((state) => {
    const next = { ...state, profile };
    persistLegacy(next);
    return { profile };
  }),
  setGoals: (goals) => set((state) => {
    const next = { ...state, goals };
    persistLegacy(next);
    return { goals };
  }),
  setApplicationProfile: (ap) => set((state) => {
    const next = { ...state, ap };
    persistLegacy(next);
    return { ap };
  }),
  setLegacy: (updates) => set((state) => {
    const next = { ...state, ...updates };
    persistLegacy(next);
    return updates;
  }),
  addChecklist: (checklist) =>
    set((state) => ({
      checklists: [checklist, ...state.checklists.filter((item) => item.id !== checklist.id)],
    })),
  updateChecklistItem: (checklistId, itemId, done) =>
    set((state) => ({
      checklists: state.checklists.map((checklist) =>
        checklist.id === checklistId
          ? {
              ...checklist,
              items: checklist.items.map((item) => (item.id === itemId ? { ...item, done } : item)),
            }
          : checklist,
      ),
    })),
  updateChecklist: (checklistId, updates) =>
    set((state) => ({
      checklists: state.checklists.map((checklist) =>
        checklist.id === checklistId ? { ...checklist, ...updates } : checklist,
      ),
    })),
  removeChecklist: (checklistId) =>
    set((state) => ({ checklists: state.checklists.filter((item) => item.id !== checklistId) })),
  addCheck: (check) =>
    set((state) => ({ checkHistory: [check, ...state.checkHistory].slice(0, 100) })),
  setSettings: (settings) =>
    set((state) => {
      const next = { ...state.settings, ...settings };
      if (typeof window !== "undefined") localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return { settings: next };
    }),
  setHydrated: (hydrated) => set({ hydrated }),
  setSyncError: (syncError) => set({ syncError }),
  replaceAppData: (data) => set(data),
}));

export function getAppData(): AppData {
  const { profile, checklists, checkHistory } = useVulaStore.getState();
  return { profile, checklists, checkHistory };
}
