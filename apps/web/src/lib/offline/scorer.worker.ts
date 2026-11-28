import { vulaScore } from "./vulaScorer.js";

interface ScorerWorkerContext {
  onmessage: ((event: MessageEvent<{ text: string }>) => void) | null;
  postMessage(message: unknown): void;
}

const worker = self as unknown as ScorerWorkerContext;

worker.onmessage = async (event: MessageEvent<{ text: string }>) => {
  try {
    const response = await fetch("/models/vula_scam_model.json");
    if (!response.ok) {
      worker.postMessage({ error: "Offline check not installed yet." });
      return;
    }
    const model = (await response.json()) as Parameters<typeof vulaScore>[1];
    const result = vulaScore(event.data.text, model);
    worker.postMessage({ flags: result.flags });
  } catch {
    worker.postMessage({ error: "Offline check not installed yet." });
  }
};

export {};
