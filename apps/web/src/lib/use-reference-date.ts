"use client";

import { useSyncExternalStore } from "react";

function getLocalDate(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function useReferenceDate(): string | null {
  return useSyncExternalStore(
    () => () => {},
    getLocalDate,
    () => null,
  );
}
