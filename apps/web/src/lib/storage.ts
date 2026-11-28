import { get, set, del, keys } from "idb-keyval";
import type { AppData } from "./types";

const APP_DATA_KEY = "vula-app-data-v1";

export async function readAppData(): Promise<AppData | undefined> {
  return get<AppData>(APP_DATA_KEY);
}

export async function writeAppData(data: AppData): Promise<void> {
  await set(APP_DATA_KEY, data);
}

export async function clearLocalData(): Promise<void> {
  const allKeys = await keys();
  await Promise.all(allKeys.map((key) => del(key)));
}

export function scrubPosterText(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email removed]")
    .replace(/(?:\+?27|0)\s?(?:\d[\s-]?){8,10}\b/g, "[number removed]")
    .replace(/\b\d{13}\b/g, "[ID number removed]")
    .slice(0, 500);
}
