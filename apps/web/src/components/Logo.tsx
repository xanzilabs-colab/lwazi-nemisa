export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`logo-mark${compact ? " logo-mark-compact" : ""}`} aria-label="Lwazi">
      <svg aria-hidden="true" viewBox="0 0 30 30">
        <path d="M4 3h13v24H4z" fill="#f5b324" />
        <path d="m17 3 9 3v21h-9z" fill="#fff" />
        <path d="M7 7h7v17H7z" fill="#c98a00" opacity=".35" />
      </svg>
      {!compact && <span>Lwazi</span>}
    </span>
  );
}
