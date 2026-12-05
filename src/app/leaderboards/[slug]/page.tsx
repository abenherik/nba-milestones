import { notFound } from "next/navigation";
import Link from "next/link";
import { AgePills } from "@/components/AgePills";
import { Card } from "@/components/Card";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { MetricTabs } from "@/components/MetricTabs";
import { PageHeader } from "@/components/PageHeader";
import { ageAt } from "@/lib/age";
import { getBeforeAge, getReboundsTotals, type Metric } from "@/lib/leaderboards";
import { getMilestoneLeaderboard, MILESTONE_PRESETS } from "@/lib/milestones";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const metricBySlug: Record<string, Metric> = {
  "blocks-before-age": "blocks",
  "points-before-age": "points",
  "rebounds-before-age": "rebounds",
  "steals-before-age": "steals",
  "assists-before-age": "assists",
};

type SearchParams = {
  age?: string;
  includePlayoffs?: string;
  preset?: string;
};

function selectedAge(value?: string, fallback = 25) {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? Math.max(18, Math.min(40, Math.trunc(parsed))) : fallback;
}

function playoffsEnabled(value?: string) {
  return value === "1" || value === "true";
}

function MethodologyLink() {
  return (
    <p className="mt-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
      <Link href="/about" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
        How are these stats calculated?
      </Link>
    </p>
  );
}

export default async function LeaderboardRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const age = selectedAge(query.age);
  const includePlayoffs = playoffsEnabled(query.includePlayoffs);

  if (slug === "rebounds-totals") {
    const rows = await getReboundsTotals(includePlayoffs);
    return (
      <section className="mx-auto max-w-4xl space-y-4">
        <PageHeader
          title={`All-time Rebounds${includePlayoffs ? " (Including Playoffs)" : ""}`}
          subtitle="Career rebound totals for the regular season by default."
        />
        <Card className="p-4">
          <form action="/leaderboards/rebounds-totals" className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name="includePlayoffs" value="1" defaultChecked={includePlayoffs} />
              Include Playoffs
            </label>
            <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700">
              Apply
            </button>
          </form>
        </Card>
        <LeaderboardTable
          valueHeader="Rebounds"
          rows={rows.map((row) => ({
            key: row.playerId,
            name: row.playerName,
            value: row.value,
            isActive: Boolean(row.isActive),
          }))}
        />
        <MethodologyLink />
      </section>
    );
  }

  if (slug === "milestones") {
    const preset = MILESTONE_PRESETS.find((item) => item.key === query.preset) ?? MILESTONE_PRESETS[0];
    const rows = await getMilestoneLeaderboard(preset, age, includePlayoffs);
    const today = new Date().toISOString().slice(0, 10);

    return (
      <section className="mx-auto max-w-5xl">
        <PageHeader
          title={`${preset.label} before age ${age}`}
          subtitle={`Strict cutoff: excludes games on the player's ${age}th birthday. ${includePlayoffs ? "Includes playoffs." : "Regular season only."}`}
          right={<MetricTabs current="milestones" age={age} includePlayoffs={includePlayoffs} />}
        />

        <Card className="mb-4 space-y-4 p-4">
          <nav aria-label="Milestone game category" className="flex flex-wrap gap-2">
            {MILESTONE_PRESETS.map((item) => {
              const params = new URLSearchParams({ age: String(age), preset: item.key });
              if (includePlayoffs) params.set("includePlayoffs", "1");
              return (
                <Link
                  key={item.key}
                  href={`/leaderboards/milestones?${params.toString()}`}
                  aria-current={item.key === preset.key ? "page" : undefined}
                  className={`rounded border px-2 py-1 text-sm ${
                    item.key === preset.key
                      ? "border-blue-700 bg-blue-600 text-white"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <AgePills
            age={age}
            includePlayoffs={includePlayoffs}
            basePath="/leaderboards/milestones"
            preset={preset.key}
          />
          <form action="/leaderboards/milestones" className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="preset" value={preset.key} />
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" name="includePlayoffs" value="1" defaultChecked={includePlayoffs} />
              Include Playoffs
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              Age
              <input type="number" name="age" defaultValue={age} min={18} max={40} className="w-24" />
            </label>
            <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700">
              Apply
            </button>
          </form>
        </Card>

        <LeaderboardTable
          valueHeader="Games"
          rows={rows.map((row) => {
            const currentAge = ageAt(row.birthday, today);
            return {
              key: row.playerId,
              name: row.playerName,
              value: row.value,
              isActive: Boolean(row.isActive),
              inHunt: Boolean(row.isActive) && currentAge !== null && currentAge < age,
            };
          })}
        />
        <MethodologyLink />
      </section>
    );
  }

  const metric = metricBySlug[slug];
  if (!metric) notFound();

  const rows = await getBeforeAge(metric, age, includePlayoffs);
  const today = new Date().toISOString().slice(0, 10);
  const title = `${metric[0].toUpperCase()}${metric.slice(1)} before age ${age}`;

  return (
    <section className="mx-auto max-w-4xl">
      <PageHeader
        title={title}
        subtitle={`Strict cutoff: excludes games on the player's ${age}th birthday. ${includePlayoffs ? "Includes playoffs." : "Regular season only."}`}
        right={<MetricTabs current={metric} age={age} includePlayoffs={includePlayoffs} />}
      />
      <Card className="mb-4 p-4">
        <AgePills
          age={age}
          includePlayoffs={includePlayoffs}
          basePath={`/leaderboards/${slug}`}
        />
        <form action={`/leaderboards/${slug}`} className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" name="includePlayoffs" value="1" defaultChecked={includePlayoffs} />
            Include Playoffs
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            Age
            <input type="number" name="age" defaultValue={age} min={18} max={40} className="w-24" />
          </label>
          <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700">
            Apply
          </button>
        </form>
      </Card>
      <LeaderboardTable
        valueHeader={title.split(" ")[0]}
        rows={rows.map((row) => {
          const currentAge = ageAt(row.birthdate, today);
          return {
            key: row.playerId,
            name: row.playerName,
            value: row.value,
            isActive: Boolean(row.isActive),
            inHunt: Boolean(row.isActive) && currentAge !== null && currentAge < age,
          };
        })}
      />
      <MethodologyLink />
    </section>
  );
}
