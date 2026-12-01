import { redirect } from "next/navigation";
import type { Metric } from "@/lib/leaderboards";

const metrics: Metric[] = ["points", "rebounds", "assists", "blocks", "steals"];

export default async function LeaderboardsPage({
  searchParams,
}: {
  searchParams: Promise<{ metric?: string; age?: string; playoffs?: string; includePlayoffs?: string }>;
}) {
  const params = await searchParams;
  const metric = metrics.includes(params.metric as Metric)
    ? (params.metric as Metric)
    : "blocks";
  const rawAge = Number(params.age ?? 25);
  const age = Number.isFinite(rawAge) ? Math.max(18, Math.min(40, rawAge)) : 25;
  const includePlayoffs = params.playoffs === "1" || params.includePlayoffs === "1";
  const query = new URLSearchParams({ age: String(age) });
  if (includePlayoffs) query.set("includePlayoffs", "1");
  redirect(`/leaderboards/${metric}-before-age?${query.toString()}`);
}
