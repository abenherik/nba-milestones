import { queryRows } from "./database";

type ThresholdPreset = {
  key: string;
  label: string;
  kind: "thresholds";
  minPoints?: number;
  minRebounds?: number;
  minAssists?: number;
  minGames?: number;
};

type AggregatePreset = {
  key: string;
  label: string;
  kind: "doubleDouble" | "tripleDouble" | "fiveByFive";
};

export type MilestonePreset = ThresholdPreset | AggregatePreset;

export const MILESTONE_PRESETS: MilestonePreset[] = [
  { key: "g20r10", label: "20+ games with 10+ rebounds", kind: "thresholds", minRebounds: 10, minGames: 20 },
  { key: "g30r10", label: "30+ games with 10+ rebounds", kind: "thresholds", minRebounds: 10, minGames: 30 },
  { key: "g40r10", label: "40+ games with 10+ rebounds", kind: "thresholds", minRebounds: 10, minGames: 40 },
  { key: "g20r5", label: "20+ games with 5+ rebounds", kind: "thresholds", minRebounds: 5, minGames: 20 },
  { key: "g20a5", label: "20+ games with 5+ assists", kind: "thresholds", minAssists: 5, minGames: 20 },
  { key: "g20a5r5", label: "20+ games with 5+ assists and 5+ rebounds", kind: "thresholds", minAssists: 5, minRebounds: 5, minGames: 20 },
  { key: "p20r10", label: "20+pts 10+reb", kind: "thresholds", minPoints: 20, minRebounds: 10 },
  { key: "p30r10", label: "30+pts 10+reb", kind: "thresholds", minPoints: 30, minRebounds: 10 },
  { key: "p40r10", label: "40+pts 10+reb", kind: "thresholds", minPoints: 40, minRebounds: 10 },
  { key: "pts20", label: "20+pts", kind: "thresholds", minPoints: 20 },
  { key: "pts30", label: "30+pts", kind: "thresholds", minPoints: 30 },
  { key: "pts40", label: "40+pts", kind: "thresholds", minPoints: 40 },
  { key: "p20a10", label: "20+pts 10+ast", kind: "thresholds", minPoints: 20, minAssists: 10 },
  { key: "p30a10", label: "30+pts 10+ast", kind: "thresholds", minPoints: 30, minAssists: 10 },
  { key: "p40a10", label: "40+pts 10+ast", kind: "thresholds", minPoints: 40, minAssists: 10 },
  { key: "dd", label: "Double-doubles", kind: "doubleDouble" },
  { key: "td", label: "Triple-doubles", kind: "tripleDouble" },
  { key: "5x5", label: "5x5 games", kind: "fiveByFive" },
];

export const WATCHLIST_MILESTONE_PRESETS = MILESTONE_PRESETS.filter((preset) =>
  ["p20r10", "p30r10", "p40r10", "p20a10", "p30a10", "p40a10", "pts20", "pts30", "pts40"].includes(preset.key),
) as ThresholdPreset[];

const THRESHOLD_COLUMNS = [
  ["minPoints", "points"],
  ["minRebounds", "rebounds"],
  ["minAssists", "assists"],
] as const;

function thresholdConditions(preset: ThresholdPreset, tableAlias: string): string[] {
  return THRESHOLD_COLUMNS.flatMap(([key, column]) => {
    const threshold = preset[key];
    return threshold === undefined ? [] : [`${tableAlias}.${column} >= ${threshold}`];
  });
}

function aggregateCondition(preset: AggregatePreset, tableAlias: string): string {
  if (preset.kind === "fiveByFive") {
    return `${tableAlias}.points >= 5 AND ${tableAlias}.rebounds >= 5 AND ${tableAlias}.assists >= 5 AND ${tableAlias}.blocks >= 5 AND ${tableAlias}.steals >= 5`;
  }

  const required = preset.kind === "doubleDouble" ? 2 : 3;
  return `((CASE WHEN ${tableAlias}.points >= 10 THEN 1 ELSE 0 END)
    + (CASE WHEN ${tableAlias}.rebounds >= 10 THEN 1 ELSE 0 END)
    + (CASE WHEN ${tableAlias}.assists >= 10 THEN 1 ELSE 0 END)
    + (CASE WHEN ${tableAlias}.blocks >= 10 THEN 1 ELSE 0 END)
    + (CASE WHEN ${tableAlias}.steals >= 10 THEN 1 ELSE 0 END)) >= ${required}`;
}

export async function getMilestoneLeaderboard(
  preset: MilestonePreset,
  age: number,
  includePlayoffs = false,
) {
  const conditions = [
    "s.age_at_game IS NOT NULL",
    "s.age_at_game < $1",
    includePlayoffs
      ? "s.season_type IN ('Regular Season', 'Playoffs')"
      : "s.season_type = 'Regular Season'",
  ];
  if (preset.kind === "thresholds") {
    conditions.push(...thresholdConditions(preset, "s"));
  } else {
    conditions.push(aggregateCondition(preset, "s"));
  }

  const params: unknown[] = [age];
  let having = "";
  if (preset.kind === "thresholds" && preset.minGames !== undefined) {
    params.push(preset.minGames);
    having = `HAVING COUNT(*) >= $${params.length}`;
  }

  const rows = await queryRows<{
    playerId: string;
    playerName: string;
    birthday: string | null;
    isActive: boolean | number;
    value: number | string;
  }>(`
    SELECT s.player_id AS "playerId",
           p.full_name AS "playerName",
           p.birthdate AS "birthday",
           p.is_active AS "isActive",
           COUNT(*) AS value
    FROM game_stats s
    JOIN players p ON p.id = s.player_id
    WHERE ${conditions.join(" AND ")}
    GROUP BY s.player_id, p.full_name, p.birthdate, p.is_active
    ${having}
    ORDER BY value DESC, p.full_name ASC
    LIMIT 25
  `, params);

  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}

export type WatchlistMilestoneStat = {
  leaderboard: string;
  category: "totals" | "games";
  metric: string;
  age: number;
  rank: number;
  value: number;
  nextRank: null | { needed: number; rank: number; player: string };
};

type RankedRow = {
  age: number | string;
  value: number | string;
  position: number | string;
  nextValue: number | string | null;
  nextPlayer: string | null;
};

type MetricRankedRow = RankedRow & { metric: string };
type GameRankedRow = RankedRow & { key: string; label: string };

function ageValues(ages: number[]) {
  return ages.map((_, index) => `(CAST($${index + 1} AS INTEGER))`).join(", ");
}

function toStat(
  row: RankedRow,
  leaderboard: string,
  category: WatchlistMilestoneStat["category"],
  metric: string,
): WatchlistMilestoneStat {
  const value = Number(row.value);
  const rank = Number(row.position);
  const nextValue = row.nextValue === null ? null : Number(row.nextValue);
  return {
    leaderboard,
    category,
    metric,
    age: Number(row.age),
    rank,
    value,
    nextRank: nextValue === null || !row.nextPlayer
      ? null
      : { needed: nextValue - value + 1, rank: rank - 1, player: row.nextPlayer },
  };
}

export async function getWatchlistMilestones(playerId: string, ages: number[]) {
  if (ages.length === 0) return [];

  const metrics = ["points", "rebounds", "assists", "steals", "blocks"];
  const metricValues = metrics.map((metric) => `('${metric}')`).join(", ");
  const maxAgeParam = `$${ages.length + 1}`;
  const playerParam = `$${ages.length + 2}`;
  const metricRows = await queryRows<MetricRankedRow>(`
    WITH ages(age) AS (VALUES ${ageValues(ages)}),
    metrics(metric) AS (VALUES ${metricValues}),
    per_age AS (
      SELECT s.player_id, s.age_at_game,
             SUM(s.points) AS points,
             SUM(s.rebounds) AS rebounds,
             SUM(s.assists) AS assists,
             SUM(s.steals) AS steals,
             SUM(s.blocks) AS blocks
      FROM game_stats s
      WHERE s.age_at_game IS NOT NULL
        AND s.age_at_game < CAST(${maxAgeParam} AS INTEGER)
        AND s.season_type = 'Regular Season'
      GROUP BY s.player_id, s.age_at_game
    ),
    cumulative AS (
      SELECT a.age, stats.player_id,
             SUM(stats.points) AS points,
             SUM(stats.rebounds) AS rebounds,
             SUM(stats.assists) AS assists,
             SUM(stats.steals) AS steals,
             SUM(stats.blocks) AS blocks
      FROM ages a
      JOIN per_age stats ON stats.age_at_game < a.age
      GROUP BY a.age, stats.player_id
    ),
    totals AS (
      SELECT c.age, c.player_id, m.metric,
             CASE m.metric
               WHEN 'points' THEN c.points
               WHEN 'rebounds' THEN c.rebounds
               WHEN 'assists' THEN c.assists
               WHEN 'steals' THEN c.steals
               WHEN 'blocks' THEN c.blocks
             END AS value
      FROM cumulative c
      CROSS JOIN metrics m
    ),
    qualified AS (
      SELECT age, player_id, metric, value
      FROM totals
      WHERE value > 0
    ),
    ranked AS (
      SELECT t.age, t.metric, t.player_id, p.full_name, t.value,
             ROW_NUMBER() OVER (
               PARTITION BY t.age, t.metric
               ORDER BY t.value DESC, p.full_name ASC, p.id ASC
             ) AS position,
             LAG(t.value) OVER (
               PARTITION BY t.age, t.metric
               ORDER BY t.value DESC, p.full_name ASC, p.id ASC
             ) AS "nextValue",
             LAG(p.full_name) OVER (
               PARTITION BY t.age, t.metric
               ORDER BY t.value DESC, p.full_name ASC, p.id ASC
             ) AS "nextPlayer"
      FROM qualified t
      JOIN players p ON p.id = t.player_id
    )
    SELECT age, metric, value, position, "nextValue", "nextPlayer"
    FROM ranked
    WHERE player_id = ${playerParam} AND position <= 25
  `, [...ages, Math.max(...ages), playerId]);

  const presetParams: unknown[] = [];
  const presetStart = ages.length + 2;
  const presetValues = WATCHLIST_MILESTONE_PRESETS.map((preset) => {
    const values = [preset.key, preset.label].map((value) => {
      presetParams.push(value);
      return `CAST($${presetStart + presetParams.length - 1} AS TEXT)`;
    });
    return `(${values.join(", ")})`;
  }).join(", ");
  const perAgeMilestoneColumns = WATCHLIST_MILESTONE_PRESETS.map((preset) => {
    const condition = thresholdConditions(preset, "s").join(" AND ");
    return `SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END) AS ${preset.key}`;
  });
  const cumulativeMilestoneColumns = WATCHLIST_MILESTONE_PRESETS.map(
    (preset) => `SUM(stats.${preset.key}) AS ${preset.key}`,
  );
  const milestoneCases = WATCHLIST_MILESTONE_PRESETS.map(
    (preset) => `WHEN '${preset.key}' THEN c.${preset.key}`,
  ).join(" ");
  const milestonePlayerParam = `$${ages.length + presetParams.length + 2}`;
  const milestoneRows = await queryRows<GameRankedRow>(`
    WITH ages(age) AS (VALUES ${ageValues(ages)}),
    per_age AS (
      SELECT s.player_id, s.age_at_game,
             ${perAgeMilestoneColumns.join(",\n             ")}
      FROM game_stats s
      WHERE s.age_at_game IS NOT NULL
        AND s.age_at_game < CAST($${ages.length + 1} AS INTEGER)
        AND s.season_type = 'Regular Season'
      GROUP BY s.player_id, s.age_at_game
    ),
    presets(key, label) AS (VALUES ${presetValues}),
    cumulative AS (
      SELECT a.age, stats.player_id,
             ${cumulativeMilestoneColumns.join(",\n             ")}
      FROM ages a
      JOIN per_age stats ON stats.age_at_game < a.age
      GROUP BY a.age, stats.player_id
    ),
    counts AS (
      SELECT c.age, preset.key, preset.label, c.player_id,
             CASE preset.key ${milestoneCases} END AS value
      FROM cumulative c
      CROSS JOIN presets preset
    ),
    ranked AS (
      SELECT c.age, c.key, c.label, c.player_id, p.full_name, c.value,
             ROW_NUMBER() OVER (
               PARTITION BY c.age, c.key
               ORDER BY c.value DESC, p.full_name ASC, p.id ASC
             ) AS position,
             LAG(c.value) OVER (
               PARTITION BY c.age, c.key
               ORDER BY c.value DESC, p.full_name ASC, p.id ASC
             ) AS "nextValue",
             LAG(p.full_name) OVER (
               PARTITION BY c.age, c.key
               ORDER BY c.value DESC, p.full_name ASC, p.id ASC
             ) AS "nextPlayer"
      FROM counts c
      JOIN players p ON p.id = c.player_id
    )
    SELECT age, key, label, value, position, "nextValue", "nextPlayer"
    FROM ranked
    WHERE player_id = ${milestonePlayerParam} AND position <= 25 AND value > 0
  `, [...ages, Math.max(...ages), ...presetParams, playerId]);

  const metricOrder = new Map(metrics.map((metric, index) => [metric, index]));
  const presetOrder = new Map(WATCHLIST_MILESTONE_PRESETS.map((preset, index) => [preset.key, index]));
  const totals = metricRows
    .map((row) => toStat(row, `${row.metric} before age ${row.age}`, "totals", row.metric))
    .sort((a, b) => (metricOrder.get(a.metric) ?? 0) - (metricOrder.get(b.metric) ?? 0) || a.age - b.age);
  const milestoneStats = milestoneRows
    .map((row) => toStat(row, `${row.label} before age ${row.age}`, "games", row.key))
    .sort((a, b) => (presetOrder.get(a.metric) ?? 0) - (presetOrder.get(b.metric) ?? 0) || a.age - b.age);

  return [...totals, ...milestoneStats];
}
