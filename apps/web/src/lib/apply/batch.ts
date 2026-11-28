export const MAX_APPLY_BATCH = 5;

export interface ApplyBatchTarget {
  url: string;
  title: string;
  organization: string;
  recipeId?: string;
}

export interface ApplyBatchRun {
  items: ApplyBatchTarget[];
  index: number;
  status: "starting" | "running" | "review" | "complete" | "stopped";
  currentJobId?: string;
  lastJobId?: string;
  message?: string;
}

export function toggleBatchSelection(selectedIds: string[], id: string): {
  selectedIds: string[];
  limitReached: boolean;
} {
  if (selectedIds.includes(id)) {
    return { selectedIds: selectedIds.filter((selectedId) => selectedId !== id), limitReached: false };
  }
  if (selectedIds.length >= MAX_APPLY_BATCH) {
    return { selectedIds, limitReached: true };
  }
  return { selectedIds: [...selectedIds, id], limitReached: false };
}
