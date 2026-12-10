import { queryRows } from "./database";

export type Metric = "points" | "rebounds" | "assists" | "blocks" | "steals";

const metricColumns: Record<Metric, string> = {
  points: "points",
  rebounds: "rebounds",
  assists: "assists",
  blocks: "blocks",
  steals: "steals",
};

export async function getBeforeAge(metric: Metric, age: number, includePlayoffs = false) {
  const seasonFilter = includePlayoffs
    ? "s.season_type IN ('Regular Season', 'Playoffs')"
    : "s.season_type = 'Regular Season'";
  const adjustmentSeasonFilter = includePlayoffs
    ? "a.season_type IN ('Regular Season', 'Playoffs')"
    : "a.season_type = 'Regular Season'";
  const column = metricColumns[metric];
  const adjustmentAgeParam = metric === "steals" ? "$2" : "$1";
  const adjustments = metric === "steals"
    ? `
    UNION ALL
    SELECT a.player_id, SUM(a.value_delta) AS value
    FROM season_stat_adjustments a
    WHERE a.metric = 'steals'
      AND a.age_at_season < ${adjustmentAgeParam}
      AND ${adjustmentSeasonFilter}
    GROUP BY a.player_id`
    : "";

  const rows = await queryRows<{
    playerId: string;
    playerName: string;
    birthdate: string | null;
    isActive: boolean | number;
    value: number | string;
  }>(`
    WITH player_totals AS (
      SELECT s.player_id, SUM(s.${column}) AS value
      FROM game_stats s
      WHERE s.age_at_game IS NOT NULL
        AND s.age_at_game < $1
        AND ${seasonFilter}
      GROUP BY s.player_id
      ${adjustments}
    ),
    totals AS (
      SELECT player_id, SUM(value) AS value
      FROM player_totals
      GROUP BY player_id
    )
    SELECT p.id AS "playerId",
           p.full_name AS "playerName",
           p.birthdate AS "birthdate",
           p.is_active AS "isActive",
           totals.value AS value
    FROM totals
    JOIN players p ON p.id = totals.player_id
    WHERE totals.value > 0
    ORDER BY value DESC, p.full_name ASC
    LIMIT 25
  `, metric === "steals" ? [age, age] : [age]);

  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}

export async function getReboundsTotals(includePlayoffs = false) {
  const seasonFilter = includePlayoffs
    ? "s.season_type IN ('Regular Season', 'Playoffs')"
    : "s.season_type = 'Regular Season'";
  const rows = await queryRows<{
    playerId: string;
    playerName: string;
    birthdate: string | null;
    isActive: boolean | number;
    value: number | string;
  }>(`
    SELECT s.player_id AS "playerId",
           p.full_name AS "playerName",
           p.birthdate AS "birthdate",
           p.is_active AS "isActive",
           SUM(s.rebounds) AS value
    FROM game_stats s
    JOIN players p ON p.id = s.player_id
    WHERE ${seasonFilter}
    GROUP BY s.player_id, p.full_name, p.birthdate, p.is_active
    HAVING SUM(s.rebounds) > 0
    ORDER BY value DESC, p.full_name ASC
    LIMIT 25
  `);
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
}
