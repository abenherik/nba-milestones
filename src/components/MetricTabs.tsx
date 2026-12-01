import Link from "next/link";
import type { Metric } from "@/lib/leaderboards";

export function MetricTabs({
  current,
  age,
  includePlayoffs,
}: {
  current: Metric | "milestones";
  age: number;
  includePlayoffs: boolean;
}) {
  const tabs: Array<{ key: Metric | "milestones"; label: string; href: string }> = [
    { key: "blocks", label: "Blocks", href: `/leaderboards/blocks-before-age` },
    { key: "points", label: "Points", href: `/leaderboards/points-before-age` },
    { key: "rebounds", label: "Rebounds", href: `/leaderboards/rebounds-before-age` },
    { key: "steals", label: "Steals", href: `/leaderboards/steals-before-age` },
    { key: "assists", label: "Assists", href: `/leaderboards/assists-before-age` },
    { key: "milestones", label: "Milestone Games", href: "/leaderboards/milestones" },
  ];

  return (
    <nav aria-label="Leaderboard category" className="mb-5 overflow-x-auto">
      <ul className="inline-flex gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
        {tabs.map((tab) => {
          const query = new URLSearchParams({ age: String(age) });
          if (includePlayoffs) query.set("includePlayoffs", "1");
          const href = `${tab.href}?${query.toString()}`;
          const active = tab.key === current;
          return (
            <li key={tab.key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`block whitespace-nowrap rounded-md border px-3 py-1.5 text-sm ${
                  active
                    ? "border-zinc-300 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-800"
                    : tab.key === "milestones"
                      ? "border-transparent text-indigo-700 hover:bg-white/60 dark:text-indigo-300 dark:hover:bg-white/10"
                      : "border-transparent text-zinc-700 hover:bg-white/60 dark:text-zinc-300 dark:hover:bg-white/10"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
