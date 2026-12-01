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
  const column = metricColumns[metric];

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
           SUM(s.${column}) AS value
    FROM game_stats s
    JOIN players p ON p.id = s.player_id
    WHERE s.age_at_game IS NOT NULL
      AND s.age_at_game < $1
      AND ${seasonFilter}
    GROUP BY s.player_id, p.full_name, p.birthdate, p.is_active
    HAVING SUM(s.${column}) > 0
    ORDER BY value DESC, p.full_name ASC
    LIMIT 25
  `, [age]);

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
