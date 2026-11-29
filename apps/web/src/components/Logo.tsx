import Image from "next/image";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`logo-mark${compact ? " logo-mark-compact" : ""}`}>
      <Image
        src={compact ? "/logo-icon.png" : "/logo+name.png"}
        alt="Lwazi"
        width={compact ? 300 : 535}
        height={300}
        priority
      />
    </span>
  );
}
