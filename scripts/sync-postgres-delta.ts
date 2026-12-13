import Database from "better-sqlite3";
import pg from "pg";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { buildInsertStatement, getUpdateSeasons } from "./nba-seasons";

type PlayerRow = {
  id: string;
  full_name: string;
  birthdate: string | null;
  is_active: number | null;
  draft_year: number | null;
  draft_round: number | null;
  draft_number: number | null;
};

type GameRow = { id: string; game_date: string };

type GameStatRow = {
  game_id: string;
  player_id: string;
  season: string;
  season_type: string;
  minutes: string | null;
  points: number;
  rebounds: number;
  assists: number;
  blocks: number;
  steals: number;
  age_at_game: number | null;
};

const BATCH_SIZE = 500;

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

function latestDate(values: string[]): string | null {
  return values
    .map((value) => ({ value, time: Date.parse(value) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((left, right) => right.time - left.time)[0]?.value ?? null;
}

async function insertBatches<T>(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  rows: T[],
  conflictColumns: string[],
  updateColumns: string[],
  toValues: (row: T) => unknown[],
  preserveExistingOnNull: string[] = [],
): Promise<number> {
  let affected = 0;
  for (const batch of chunks(rows, BATCH_SIZE)) {
    const statement = buildInsertStatement(
      table,
      columns,
      batch.map(toValues),
      conflictColumns,
      updateColumns,
      preserveExistingOnNull,
    );
    const result = await client.query(statement.text, statement.values);
    affected += result.rowCount ?? 0;
  }
  return affected;
}

export async function syncPostgresDelta(options: { dryRun?: boolean } = {}) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to sync the NBA delta to PostgreSQL.");
  }

  const sourcePath =
    process.env.DATABASE_PATH ??
    path.resolve(process.cwd(), "data", "nba-milestones.sqlite");
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
  const pool = new pg.Pool({ connectionString, max: 2 });
  const { season, previousSeason } = getUpdateSeasons();
  const seasons = [previousSeason, season];
  const placeholders = seasons.map(() => "?").join(", ");
  let client: pg.PoolClient | undefined;
  let inTransaction = false;

  try {
    const summary = source.prepare(`
      SELECT season, COUNT(*) AS player_game_rows,
             COUNT(DISTINCT game_id) AS games
      FROM game_stats
      WHERE season IN (${placeholders})
      GROUP BY season
    `).all(...seasons) as Array<{
      season: string;
      player_game_rows: number;
      games: number;
    }>;
    const summaryBySeason = new Map(summary.map((row) => [row.season, row]));
    for (const selectedSeason of seasons) {
      const entry = summaryBySeason.get(selectedSeason);
      if (!entry || entry.player_game_rows === 0 || entry.games === 0) {
        throw new Error(
          `No game data for ${selectedSeason} in ${sourcePath}; refusing to sync an incomplete source.`,
        );
      }
    }

    const players = source.prepare(`
      SELECT id, full_name, birthdate, is_active, draft_year, draft_round, draft_number
      FROM players
    `).all() as PlayerRow[];
    const games = source.prepare(`
      SELECT DISTINCT g.id, g.game_date
      FROM games g
      JOIN game_stats s ON s.game_id = g.id
      WHERE s.season IN (${placeholders})
    `).all(...seasons) as GameRow[];
    const gameStats = source.prepare(`
      SELECT game_id, player_id, season, season_type, minutes,
             points, rebounds, assists, blocks, steals, age_at_game
      FROM game_stats
      WHERE season IN (${placeholders})
    `).all(...seasons) as GameStatRow[];
    const lastGameDate = latestDate(games.map((game) => game.game_date));

    client = await pool.connect();
    await client.query("SELECT id FROM players LIMIT 0");
    await client.query("SELECT id FROM games LIMIT 0");
    await client.query("SELECT game_id FROM game_stats LIMIT 0");

    const plan = {
      seasons,
      players: players.length,
      games: games.length,
      playerGameRows: gameStats.length,
      latestGameDate: lastGameDate,
      dryRun: options.dryRun ?? false,
    };
    if (options.dryRun) {
      console.log(JSON.stringify(plan, null, 2));
      return plan;
    }

    await client.query("BEGIN");
    inTransaction = true;

    const playersSynced = await insertBatches(
      client,
      "players",
      [
        "id",
        "full_name",
        "birthdate",
        "is_active",
        "draft_year",
        "draft_round",
        "draft_number",
      ],
      players,
      ["id"],
      [
        "full_name",
        "birthdate",
        "is_active",
        "draft_year",
        "draft_round",
        "draft_number",
      ],
      (player) => [
        player.id,
        player.full_name,
        player.birthdate?.slice(0, 10) ?? null,
        player.is_active === 1,
        player.draft_year,
        player.draft_round,
        player.draft_number,
      ],
      ["birthdate", "draft_year", "draft_round", "draft_number"],
    );
    const gamesSynced = await insertBatches(
      client,
      "games",
      ["id", "game_date"],
      games,
      ["id"],
      ["game_date"],
      (game) => [game.id, game.game_date],
    );
    const gameStatsSynced = await insertBatches(
      client,
      "game_stats",
      [
        "game_id",
        "player_id",
        "season",
        "season_type",
        "minutes",
        "points",
        "rebounds",
        "assists",
        "blocks",
        "steals",
        "age_at_game",
      ],
      gameStats,
      ["game_id", "player_id"],
      [
        "season",
        "season_type",
        "minutes",
        "points",
        "rebounds",
        "assists",
        "blocks",
        "steals",
        "age_at_game",
      ],
      (stat) => [
        stat.game_id,
        stat.player_id,
        stat.season,
        stat.season_type,
        stat.minutes,
        stat.points,
        stat.rebounds,
        stat.assists,
        stat.blocks,
        stat.steals,
        stat.age_at_game,
      ],
    );

    if (
      playersSynced !== players.length ||
      gamesSynced !== games.length ||
      gameStatsSynced !== gameStats.length
    ) {
      throw new Error(
        `Delta sync row-count mismatch (players ${playersSynced}/${players.length}, games ${gamesSynced}/${games.length}, stats ${gameStatsSynced}/${gameStats.length}).`,
      );
    }

    await client.query(`
      INSERT INTO app_metadata(key, value)
      VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, ["game_logs_last_updated", new Date().toISOString()]);

    await client.query("COMMIT");
    inTransaction = false;

    const result = {
      ...plan,
      dryRun: false,
      synced: {
        players: playersSynced,
        games: gamesSynced,
        playerGameRows: gameStatsSynced,
      },
    };
    console.log(JSON.stringify(result, null, 2));
    return result;
  } catch (error) {
    if (client && inTransaction) {
      await client.query("ROLLBACK");
      inTransaction = false;
    }
    throw error;
  } finally {
    client?.release();
    await pool.end();
    source.close();
  }
}

async function main() {
  loadEnvConfig(process.cwd());
  await syncPostgresDelta({ dryRun: process.argv.includes("--dry-run") });
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/sync-postgres-delta.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
