import { AlertTriangle, CircleHelp, CircleX, ShieldCheck } from "lucide-react";
import type { Verdict } from "@/lib/types";

const labels: Record<Verdict, string> = {
  verified: "Verified",
  needs_verification: "Needs verification",
  suspicious: "Suspicious",
  confirmed_scam: "Confirmed scam",
};

const icons = {
  verified: ShieldCheck,
  needs_verification: CircleHelp,
  suspicious: AlertTriangle,
  confirmed_scam: CircleX,
};

export function VerdictBadge({ verdict, offline = false }: { verdict: Verdict; offline?: boolean }) {
  const Icon = icons[verdict];
  const style = {
    verified: "v-verified",
    needs_verification: "v-needs",
    suspicious: "v-suspicious",
    confirmed_scam: "v-confirmed",
  }[verdict];

  return (
    <div className={`pill verdict-pill ${style}`} aria-label={`Verdict: ${labels[verdict]}`}>
      <Icon size={18} aria-hidden="true" />
      {labels[verdict]}
      {offline && <span className="tiny"> · Offline check</span>}
    </div>
  );
}
