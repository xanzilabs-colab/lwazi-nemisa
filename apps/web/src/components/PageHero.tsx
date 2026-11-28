import type { PropsWithChildren, ReactNode } from "react";

type HeroStat = { value: string | number; label: string };

export function PageHero({ id, title, sub, stats, pill, children }: PropsWithChildren<{
  id?: string;
  title: string;
  sub?: string;
  stats?: HeroStat[];
  pill?: ReactNode;
}>) {
  return (
    <div className="pad page-hero">
      <h1 id={id}>{title}</h1>
      {sub && <p className="hero-sub">{sub}</p>}
      {stats && stats.length > 0 && (
        <div className="hero-stats">
          {stats.map((stat) => <div key={stat.label}><b>{stat.value}</b><span>{stat.label}</span></div>)}
        </div>
      )}
      {pill}
      {children}
    </div>
  );
}