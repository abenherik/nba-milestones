import { getBeforeAge, type Metric } from "@/lib/leaderboards";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ metric?: string; age?: string; playoffs?: string }>;
};

const metrics: Metric[] = ["points", "rebounds", "assists", "blocks", "steals"];

export default async function LeaderboardsPage({ searchParams }: Props) {
  const params = await searchParams;
  const metric = metrics.includes(params.metric as Metric)
    ? (params.metric as Metric)
    : "points";
  const age = Math.max(18, Math.min(45, Number(params.age ?? 25)));
  const includePlayoffs = params.playoffs === "1";
  const rows = await getBeforeAge(metric, age, includePlayoffs);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-orange-500">
          Before age
        </p>
        <h1 className="mt-2 text-3xl font-bold">
          {metric} before age {age}
        </h1>
      </header>

      <form className="mt-6 flex flex-wrap gap-3">
        {metrics.map((item) => (
          <button
            key={item}
            name="metric"
            value={item}
            className={`rounded-full border px-4 py-2 text-sm ${
              item === metric ? "bg-orange-500 text-white" : ""
            }`}
          >
            {item}
          </button>
        ))}
        <label className="flex items-center gap-2 rounded-full border px-4 py-2 text-sm">
          Age
          <input
            name="age"
            type="number"
            min="18"
            max="45"
            defaultValue={age}
            className="w-16 bg-transparent"
          />
        </label>
        <label className="flex items-center gap-2 rounded-full border px-4 py-2 text-sm">
          <input name="playoffs" type="checkbox" value="1" defaultChecked={includePlayoffs} />
          Include playoffs
        </label>
        <button className="rounded-full bg-zinc-950 px-4 py-2 text-sm text-white">
          Apply
        </button>
      </form>

      <div className="mt-8 overflow-hidden rounded-2xl border">
        {rows.map((row, index) => (
          <div
            key={row.playerId}
            className="grid grid-cols-[3rem_1fr_auto] items-center border-b px-4 py-4 last:border-b-0"
          >
            <span className="text-sm font-bold text-zinc-400">{index + 1}</span>
            <div>
              <p className="font-semibold">{row.playerName}</p>
              <p className="text-xs text-zinc-500">
                {row.isActive ? "Active" : "Inactive"}
              </p>
            </div>
            <strong>{row.value.toLocaleString()}</strong>
          </div>
        ))}
      </div>
    </main>
  );
}
