import { Check, CircleHelp, X } from "lucide-react";
import type { Evidence } from "@/lib/types";

export function EvidenceReceipt({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) {
    return <p className="muted small">No evidence receipts were returned for this check.</p>;
  }
  return (
    <div className="stack">
      {evidence.map((receipt, index) => {
        const Icon = /positive|official|valid|match/i.test(receipt.result) ? Check : /reject|red flag|mismatch/i.test(receipt.result) ? X : CircleHelp;
        return (
          <article className="receipt" key={`${receipt.check}-${receipt.date}-${index}`}>
            <div className="row">
              <span className="step-icon"><Icon size={15} aria-hidden="true" /></span>
              <h3>{receipt.check}</h3>
            </div>
            <p className="small">{receipt.result}</p>
            <div className="receipt-source">Source: {receipt.source} · {receipt.date}</div>
          </article>
        );
      })}
    </div>
  );
}
