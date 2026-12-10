import Database from "better-sqlite3";
import { loadEnvConfig } from "@next/env";
import path from "node:path";
import pg from "pg";
import { ageAt, parseYmd } from "../src/lib/age";
import { ensureSchema } from "../src/lib/schema";
import { buildInsertStatement } from "./nba-seasons";

type NbaRow = Record<string, unknown>;
type ResultSet = { headers: string[]; rowSet: unknown[][]; name?: string };
type GameType = "Regular Season" | "Playoffs";
type GameStat = {
  game_id: string;
  player_id: string;
  season: string;
  season_type: GameType;
  minutes: string;
  points: number;
  rebounds: number;
  assists: number;
  blocks: number;
  steals: number;
  age_at_game: number;
};
type Game = { id: string; game_date: string };
type PlayerTarget = { id: string; name: string };
type CareerTotals = { games: number; steals: number };
type SeasonStatAdjustment = {
  player_id: string;
  season: string;
  season_type: GameType;
  metric: "steals";
  age_at_season: number;
  value_delta: number;
};

const PLAYERS: PlayerTarget[] = [
  { id: "1884", name: "Baron Davis" },
  { id: "1503", name: "Tracy McGrady" },
  { id: "1897", name: "Metta World Peace" },
  { id: "104", name: "Benoit Benjamin" },
  { id: "76598", name: "John Drew" },
  { id: "77498", name: "Bob McAdoo" },
  { id: "202326", name: "DeMarcus Cousins" },
  { id: "2547", name: "Chris Bosh" },
];
const SEASON_TYPES: GameType[] = ["Regular Season", "Playoffs"];
const HEADERS = {
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Origin: "https://www.nba.com",
  Referer: "https://www.nba.com/",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  "x-nba-stats-origin": "stats",
  "x-nba-stats-token": "true",
};
const INSERT_BATCH_SIZE = 400;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function delayMs() {
  const parsed = Number(process.env.DELAY_MS ?? 350);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 5_000) {
    throw new Error("DELAY_MS must be an integer between 0 and 5000.");
  }
  return parsed;
}

async function fetchJson(url: string): Promise<Record<string, unknown>> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= 4; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, {
        headers: HEADERS,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`NBA Stats returned HTTP ${response.status}.`);
      }
      return await response.json() as Record<string, unknown>;
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(1_000 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError ?? new Error("NBA Stats request failed after retries.");
}

function getResultSets(json: Record<string, unknown>): ResultSet[] {
  const sets = json.resultSets;
  if (!Array.isArray(sets)) {
    throw new Error("NBA Stats returned no result sets.");
  }
  return sets as ResultSet[];
}

function getRows(result: ResultSet): NbaRow[] {
  if (!Array.isArray(result.headers) || !Array.isArray(result.rowSet)) {
    throw new Error("NBA Stats returned an invalid result set.");
  }
  return result.rowSet.map((row) =>
    Object.fromEntries(result.headers.map((header, index) => [header, row[index]])),
  );
}

function requiredText(value: unknown, description: string): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`NBA Stats returned an invalid ${description}.`);
  }
  const result = String(value).trim();
  if (!result) throw new Error(`NBA Stats returned an empty ${description}.`);
  return result;
}

function numericValue(value: unknown, description: string): number {
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0) {
    throw new Error(`NBA Stats returned an invalid ${description}.`);
  }
  return result;
}

function toIsoDate(value: string): string {
  const parsed = parseYmd(value);
  if (!parsed) throw new Error(`NBA Stats returned an invalid game date: ${value}.`);
  return [
    String(parsed.year).padStart(4, "0"),
    String(parsed.month).padStart(2, "0"),
    String(parsed.day).padStart(2, "0"),
  ].join("-");
}

function seasonLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

async function getPlayerInfo(player: PlayerTarget, pauseMs: number) {
  const url = `https://stats.nba.com/stats/commonplayerinfo?PlayerID=${player.id}`;
  const sets = getResultSets(await fetchJson(url));
  const row = sets[0] ? getRows(sets[0])[0] : undefined;
  if (!row || String(row.PERSON_ID) !== player.id) {
    throw new Error(`NBA Stats returned no player profile for ${player.name}.`);
  }
  const name = requiredText(row.DISPLAY_FIRST_LAST, "player name");
  if (name !== player.name) {
    throw new Error(`NBA Stats player ID ${player.id} resolved to unexpected name "${name}".`);
  }
  const birthdate = requiredText(row.BIRTHDATE, "birthdate").slice(0, 10);
  const fromYear = Number(row.FROM_YEAR);
  const toYear = Number(row.TO_YEAR);
  if (
    !parseYmd(birthdate) ||
    !Number.isInteger(fromYear) ||
    !Number.isInteger(toYear) ||
    fromYear > toYear
  ) {
    throw new Error(`NBA Stats returned invalid career years for ${player.name}.`);
  }
  await sleep(pauseMs);
  return { birthdate, fromYear, toYear };
}

async function getCareerTotals(
  player: PlayerTarget,
  setName: "CareerTotalsRegularSeason" | "CareerTotalsPostSeason",
  pauseMs: number,
): Promise<CareerTotals> {
  const url =
    `https://stats.nba.com/stats/playercareerstats?LeagueID=00&PerMode=Totals&PlayerID=${player.id}`;
  const sets = getResultSets(await fetchJson(url));
  const result = sets.find((set) => set.name === setName);
  const row = result ? getRows(result)[0] : undefined;
  if (!row || String(row.PLAYER_ID) !== player.id) {
    throw new Error(`NBA Stats returned no ${setName} totals for ${player.name}.`);
  }
  const totals = {
    games: numericValue(row.GP, `${setName} games played`),
    steals: numericValue(row.STL, `${setName} steals`),
  };
  await sleep(pauseMs);
  return totals;
}

async function getSeasonTotals(
  player: PlayerTarget,
  setName: "SeasonTotalsRegularSeason" | "SeasonTotalsPostSeason",
  pauseMs: number,
): Promise<Map<string, CareerTotals>> {
  const url =
    `https://stats.nba.com/stats/playercareerstats?LeagueID=00&PerMode=Totals&PlayerID=${player.id}`;
  const sets = getResultSets(await fetchJson(url));
  const result = sets.find((set) => set.name === setName);
  if (!result) {
    throw new Error(`NBA Stats returned no ${setName} totals for ${player.name}.`);
  }

  const rowsBySeason = new Map<string, NbaRow[]>();
  for (const row of getRows(result)) {
    if (String(row.PLAYER_ID) !== player.id) {
      throw new Error(`NBA Stats returned unexpected ${setName} data for ${player.name}.`);
    }
    const season = requiredText(row.SEASON_ID, "season");
    const seasonRows = rowsBySeason.get(season) ?? [];
    seasonRows.push(row);
    rowsBySeason.set(season, seasonRows);
  }

  const totalsBySeason = new Map<string, CareerTotals>();
  for (const [season, rows] of rowsBySeason) {
    const allTeamsRow = rows.find((row) => Number(row.TEAM_ID) === 0);
    const sourceRows = allTeamsRow ? [allTeamsRow] : rows;
    totalsBySeason.set(season, sourceRows.reduce<CareerTotals>(
      (totals, row) => ({
        games: totals.games + numericValue(row.GP, `${setName} games played`),
        steals: totals.steals + numericValue(row.STL, `${setName} steals`),
      }),
      { games: 0, steals: 0 },
    ));
  }
  await sleep(pauseMs);
  return totalsBySeason;
}

async function getGameLogs(
  player: PlayerTarget,
  birthdate: string,
  season: string,
  seasonType: GameType,
  pauseMs: number,
) {
  const url =
    `https://stats.nba.com/stats/playergamelog?PlayerID=${player.id}` +
    `&Season=${encodeURIComponent(season)}&SeasonType=${encodeURIComponent(seasonType)}`;
  const sets = getResultSets(await fetchJson(url));
  const rows = sets[0] ? getRows(sets[0]) : [];
  const games: Game[] = [];
  const stats: GameStat[] = [];

  for (const row of rows) {
    if (String(row.Player_ID) !== player.id) {
      throw new Error(`NBA Stats returned a game for an unexpected player (${player.name}).`);
    }
    const gameId = requiredText(row.Game_ID, "game ID");
    const gameDate = toIsoDate(requiredText(row.GAME_DATE, "game date"));
    const ageAtGame = ageAt(birthdate, gameDate);
    if (ageAtGame === null) {
      throw new Error(`Could not calculate game age for ${player.name} (${gameDate}).`);
    }
    games.push({ id: gameId, game_date: gameDate });
    stats.push({
      game_id: gameId,
      player_id: player.id,
      season,
      season_type: seasonType,
      minutes: String(row.MIN ?? ""),
      points: numericValue(row.PTS, "points"),
      rebounds: numericValue(row.REB, "rebounds"),
      assists: numericValue(row.AST, "assists"),
      blocks: numericValue(row.BLK, "blocks"),
      steals: numericValue(row.STL, "steals"),
      age_at_game: ageAtGame,
    });
  }
  await sleep(pauseMs);
  return { games, stats };
}

function validateCareerTotals(
  player: PlayerTarget,
  seasonType: GameType,
  logs: GameStat[],
  expected: CareerTotals,
  adjustments: SeasonStatAdjustment[],
) {
  const actual = {
    games: logs.length,
    steals:
      logs.reduce((total, row) => total + row.steals, 0) +
      adjustments.reduce((total, row) => total + row.value_delta, 0),
  };
  if (actual.games !== expected.games || actual.steals !== expected.steals) {
    throw new Error(
      `${player.name} ${seasonType} game logs do not match NBA career totals: ` +
      `received ${actual.games} games/${actual.steals} steals; expected ` +
      `${expected.games} games/${expected.steals} steals.`,
    );
  }
  return actual;
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

function upsertLocal(
  db: Database.Database,
  games: Game[],
  stats: GameStat[],
  adjustments: SeasonStatAdjustment[],
) {
  const upsertGame = db.prepare(`
    INSERT INTO games(id, game_date) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET game_date = excluded.game_date
  `);
  const upsertStat = db.prepare(`
    INSERT INTO game_stats(
      game_id, player_id, season, season_type, minutes,
      points, rebounds, assists, blocks, steals, age_at_game
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, player_id) DO UPDATE SET
      season = excluded.season,
      season_type = excluded.season_type,
      minutes = excluded.minutes,
      points = excluded.points,
      rebounds = excluded.rebounds,
      assists = excluded.assists,
      blocks = excluded.blocks,
      steals = excluded.steals,
      age_at_game = excluded.age_at_game
  `);

  db.exec("BEGIN");
  try {
    const playerPlaceholders = PLAYERS.map(() => "?").join(", ");
    db.prepare(
      `DELETE FROM season_stat_adjustments WHERE player_id IN (${playerPlaceholders}) AND metric = 'steals'`,
    ).run(...PLAYERS.map(({ id }) => id));
    for (const game of games) upsertGame.run(game.id, game.game_date);
    for (const stat of stats) {
      upsertStat.run(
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
      );
    }
    const upsertAdjustment = db.prepare(`
      INSERT INTO season_stat_adjustments(
        player_id, season, season_type, metric, age_at_season, value_delta
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(player_id, season, season_type, metric) DO UPDATE SET
        age_at_season = excluded.age_at_season,
        value_delta = excluded.value_delta
    `);
    for (const adjustment of adjustments) {
      upsertAdjustment.run(
        adjustment.player_id,
        adjustment.season,
        adjustment.season_type,
        adjustment.metric,
        adjustment.age_at_season,
        adjustment.value_delta,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

async function upsertPostgres(
  client: pg.PoolClient,
  games: Game[],
  stats: GameStat[],
  adjustments: SeasonStatAdjustment[],
) {
  const gameColumns = ["id", "game_date"];
  const statColumns = [
    "game_id", "player_id", "season", "season_type", "minutes",
    "points", "rebounds", "assists", "blocks", "steals", "age_at_game",
  ];
  for (const batch of chunks(games, INSERT_BATCH_SIZE)) {
    const statement = buildInsertStatement(
      "games",
      gameColumns,
      batch.map((game) => [game.id, game.game_date]),
      ["id"],
      ["game_date"],
    );
    await client.query(statement.text, statement.values);
  }
  for (const batch of chunks(stats, INSERT_BATCH_SIZE)) {
    const statement = buildInsertStatement(
      "game_stats",
      statColumns,
      batch.map((stat) => statColumns.map((column) => stat[column as keyof GameStat])),
      ["game_id", "player_id"],
      statColumns.slice(2),
    );
    await client.query(statement.text, statement.values);
  }
  await client.query(
    "DELETE FROM season_stat_adjustments WHERE player_id = ANY($1::text[]) AND metric = 'steals'",
    [PLAYERS.map(({ id }) => id)],
  );
  const adjustmentColumns = [
    "player_id", "season", "season_type", "metric", "age_at_season", "value_delta",
  ];
  for (const batch of chunks(adjustments, INSERT_BATCH_SIZE)) {
    const statement = buildInsertStatement(
      "season_stat_adjustments",
      adjustmentColumns,
      batch.map((adjustment) => [
        adjustment.player_id,
        adjustment.season,
        adjustment.season_type,
        adjustment.metric,
        adjustment.age_at_season,
        adjustment.value_delta,
      ]),
      ["player_id", "season", "season_type", "metric"],
      ["age_at_season", "value_delta"],
    );
    await client.query(statement.text, statement.values);
  }
}

export async function backfillPlayerGameLogs() {
  const envDirectory = process.env.NBA_MILESTONES_ENV_DIR ?? process.cwd();
  loadEnvConfig(envDirectory);
  const pauseMs = delayMs();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to sync the historical game logs to production.");
  }
  const configuredDatabasePath =
    process.env.DATABASE_PATH ?? path.join(envDirectory, "data", "nba-milestones.sqlite");
  if (configuredDatabasePath === ":memory:") {
    throw new Error("DATABASE_PATH must point to the existing NBA Milestones SQLite database.");
  }
  const databasePath = path.resolve(envDirectory, configuredDatabasePath);
  const db = new Database(databasePath, { readonly: false, fileMustExist: true });
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  let client: pg.PoolClient | undefined;
  let postgresTransaction = false;

  try {
    ensureSchema(db);
    db.pragma("foreign_keys = ON");

    const localPlayers = db.prepare(
      "SELECT full_name, birthdate FROM players WHERE id = ?",
    );
    const allGames = new Map<string, Game>();
    const allStats = new Map<string, GameStat>();
    const allAdjustments = new Map<string, SeasonStatAdjustment>();
    const report: Array<{
      player: string;
      regularSeason: CareerTotals;
      playoffs: CareerTotals;
      stealsAdjustedBySeason: number;
    }> = [];

    for (const player of PLAYERS) {
      const localPlayer = localPlayers.get(player.id) as
        | { full_name: string; birthdate: string | null }
        | undefined;
      if (!localPlayer || localPlayer.full_name !== player.name) {
        throw new Error(`Expected ${player.name} (${player.id}) in the local players table.`);
      }

      const info = await getPlayerInfo(player, pauseMs);
      if (
        !localPlayer.birthdate ||
        toIsoDate(localPlayer.birthdate) !== info.birthdate
      ) {
        throw new Error(`NBA and local birthdates do not match for ${player.name}.`);
      }

      const expected = {
        "Regular Season": await getCareerTotals(
          player,
          "CareerTotalsRegularSeason",
          pauseMs,
        ),
        Playoffs: await getCareerTotals(
          player,
          "CareerTotalsPostSeason",
          pauseMs,
        ),
      };
      const expectedSeasons = {
        "Regular Season": await getSeasonTotals(
          player,
          "SeasonTotalsRegularSeason",
          pauseMs,
        ),
        Playoffs: await getSeasonTotals(
          player,
          "SeasonTotalsPostSeason",
          pauseMs,
        ),
      };
      const playerLogs: Record<GameType, GameStat[]> = {
        "Regular Season": [],
        Playoffs: [],
      };
      const playerAdjustments: SeasonStatAdjustment[] = [];

      for (let startYear = info.fromYear; startYear <= info.toYear; startYear++) {
        const season = seasonLabel(startYear);
        for (const seasonType of SEASON_TYPES) {
          const result = await getGameLogs(
            player,
            info.birthdate,
            season,
            seasonType,
            pauseMs,
          );
          const seasonTotals = expectedSeasons[seasonType].get(season);
          if (!seasonTotals && result.stats.length > 0) {
            throw new Error(
              `NBA Stats returned ${seasonType} game logs without season totals for ${player.name} (${season}).`,
            );
          }
          if (result.stats.length !== (seasonTotals?.games ?? 0)) {
            throw new Error(
              `${player.name} ${seasonType} game logs do not match NBA season totals for ${season}: ` +
              `received ${result.stats.length} games; expected ${seasonTotals?.games ?? 0}.`,
            );
          }
          if (seasonTotals) {
            const loggedSteals = result.stats.reduce((total, row) => total + row.steals, 0);
            const valueDelta = seasonTotals.steals - loggedSteals;
            if (valueDelta !== 0) {
              const ages = new Set(result.stats.map((row) => row.age_at_game));
              if (ages.size !== 1) {
                throw new Error(
                  `${player.name} ${seasonType} steals need a season correction for ${season}, ` +
                  "but the season crosses an age boundary; exact before-age totals cannot be safely assigned.",
                );
              }
              playerAdjustments.push({
                player_id: player.id,
                season,
                season_type: seasonType,
                metric: "steals",
                age_at_season: result.stats[0].age_at_game,
                value_delta: valueDelta,
              });
            }
          }
          for (const game of result.games) {
            const existing = allGames.get(game.id);
            if (existing && existing.game_date !== game.game_date) {
              throw new Error(`NBA Stats returned inconsistent dates for game ${game.id}.`);
            }
            allGames.set(game.id, game);
          }
          for (const stat of result.stats) {
            const key = `${stat.game_id}:${stat.player_id}`;
            if (allStats.has(key)) {
              throw new Error(`NBA Stats returned a duplicate game log for ${player.name}.`);
            }
            allStats.set(key, stat);
            playerLogs[seasonType].push(stat);
          }
        }
      }

      const adjustmentsByType: Record<GameType, SeasonStatAdjustment[]> = {
        "Regular Season": playerAdjustments.filter(
          (adjustment) => adjustment.season_type === "Regular Season",
        ),
        Playoffs: playerAdjustments.filter(
          (adjustment) => adjustment.season_type === "Playoffs",
        ),
      };
      report.push({
        player: player.name,
        regularSeason: validateCareerTotals(
          player,
          "Regular Season",
          playerLogs["Regular Season"],
          expected["Regular Season"],
          adjustmentsByType["Regular Season"],
        ),
        playoffs: validateCareerTotals(
          player,
          "Playoffs",
          playerLogs.Playoffs,
          expected.Playoffs,
          adjustmentsByType.Playoffs,
        ),
        stealsAdjustedBySeason: playerAdjustments.length,
      });
      for (const adjustment of playerAdjustments) {
        allAdjustments.set(
          `${adjustment.player_id}:${adjustment.season}:${adjustment.season_type}:steals`,
          adjustment,
        );
      }
    }

    client = await pool.connect();
    await client.query(`
      CREATE TABLE IF NOT EXISTS season_stat_adjustments (
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        season TEXT NOT NULL,
        season_type TEXT NOT NULL,
        metric TEXT NOT NULL,
        age_at_season INTEGER NOT NULL,
        value_delta INTEGER NOT NULL,
        PRIMARY KEY (player_id, season, season_type, metric)
      )
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_season_stat_adjustments_age
      ON season_stat_adjustments(metric, season_type, age_at_season)
    `);
    await client.query("SELECT id FROM players LIMIT 0");
    await client.query("SELECT game_id FROM game_stats LIMIT 0");
    const existingPlayerIds = new Set(
      (
        await client.query<{ id: string }>(
          "SELECT id FROM players WHERE id = ANY($1::text[])",
          [PLAYERS.map(({ id }) => id)],
        )
      ).rows.map((row) => row.id),
    );
    const missingPlayer = PLAYERS.find(({ id }) => !existingPlayerIds.has(id));
    if (missingPlayer) {
      throw new Error(`Expected ${missingPlayer.name} (${missingPlayer.id}) in production.`);
    }

    upsertLocal(
      db,
      [...allGames.values()],
      [...allStats.values()],
      [...allAdjustments.values()],
    );

    await client.query("BEGIN");
    postgresTransaction = true;
    await upsertPostgres(
      client,
      [...allGames.values()],
      [...allStats.values()],
      [...allAdjustments.values()],
    );
    await client.query("COMMIT");
    postgresTransaction = false;

    console.log(JSON.stringify({
      source: "NBA Stats",
      gamesUpserted: allGames.size,
      playerGameRowsUpserted: allStats.size,
      players: report,
    }, null, 2));
  } catch (error) {
    if (postgresTransaction && client) {
      await client.query("ROLLBACK");
    }
    throw error;
  } finally {
    client?.release();
    await pool.end();
    db.close();
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/backfill-player-game-logs.ts")) {
  backfillPlayerGameLogs().catch((error) => {
    console.error(error instanceof Error ? error.message : "Player game-log backfill failed.");
    process.exitCode = 1;
  });
}
