"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function HeaderNav() {
  const pathname = usePathname() || "/";
  const links = [
    { href: "/", label: "Select Players", active: pathname === "/" || pathname.startsWith("/select-players") },
    { href: "/leaderboards/blocks-before-age", label: "Leaderboards", active: pathname.startsWith("/leaderboards") && !pathname.endsWith("rebounds-totals") },
    { href: "/leaderboards/rebounds-totals", label: "Rebounds Totals", active: pathname.endsWith("rebounds-totals") },
    { href: "/watchlist", label: "Watchlist", active: pathname.startsWith("/watchlist") },
    { href: "/about", label: "About", active: pathname.startsWith("/about") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 backdrop-blur supports-[backdrop-filter]:bg-white/60 dark:border-zinc-800 dark:supports-[backdrop-filter]:bg-zinc-950/50">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
        <nav aria-label="Main navigation" className="flex w-full gap-5 overflow-x-auto whitespace-nowrap">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.active ? "page" : undefined}
              className={`shrink-0 text-sm ${
                link.active
                  ? "font-semibold text-blue-600 dark:text-blue-400"
                  : "text-zinc-700 hover:underline dark:text-zinc-300"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
