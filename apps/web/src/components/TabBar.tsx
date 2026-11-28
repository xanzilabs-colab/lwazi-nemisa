"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileCheck2, Home, UserRound } from "lucide-react";

const tabs = [
  { href: "/", label: "Home", icon: Home },
  { href: "/prepare/", label: "Applications", icon: FileCheck2 },
  { href: "/settings/", label: "Me", icon: UserRound },
];

export function TabBar() {
  const pathname = usePathname();
  const isApplications = pathname.startsWith("/prepare/") || pathname.startsWith("/journey/");
  const isMe = pathname.startsWith("/settings/") || pathname.startsWith("/profile/") || pathname.startsWith("/about/") || pathname.startsWith("/radar/") || pathname.startsWith("/org/");
  const isDiscover = !isApplications && !isMe;

  return (
    <nav className="tab-bar" aria-label="Main navigation">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? isDiscover : href.startsWith("/prepare") ? isApplications : isMe;
        return (
          <Link
            key={href}
            href={href}
            className={`tab-link${active ? " tab-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
