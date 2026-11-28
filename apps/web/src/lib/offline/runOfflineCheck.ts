export interface OfflineCheckResult {
  flags: string[];
}

export function runOfflineCheck(text: string): Promise<OfflineCheckResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./scorer.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<OfflineCheckResult | { error: string }>) => {
      worker.terminate();
      if ("error" in event.data) reject(new Error(event.data.error));
      else resolve(event.data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("Offline check could not run in this browser."));
    };
    worker.postMessage({ text });
  });
}
