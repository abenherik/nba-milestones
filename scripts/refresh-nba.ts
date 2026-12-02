import Database from "better-sqlite3";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { ageAt } from "../src/lib/age";
import { ensureSchema } from "../src/lib/schema";
import { getUpdateSeasons } from "./nba-seasons";

type NbaRow = Record<string, unknown>;
type ResultSet = { headers: string[]; rowSet: unknown[][] };
type PlayerRecord = {
  id: string;
  fullName: string;
  birthdate: string | null;
  isActive: boolean;
  draftYear: number | null;
  draftRound: number | null;
  draftNumber: number | null;
};
type GameRecord = { id: string; gameDate: string };
type GameStatRecord = {
  gameId: string;
  playerId: string;
  season: string;
  seasonType: string;
  minutes: string;
  points: number;
  rebounds: number;
  assists: number;
  blocks: number;
  steals: number;
  ageAtGame: number | null;
};

const headers = {
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Origin: "https://www.nba.com",
  Referer: "https://www.nba.com/",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  "x-nba-stats-origin": "stats",
  "x-nba-stats-token": "true",
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url: string, retries = 4): Promise<Record<string, unknown>> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, {
        headers,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`NBA Stats returned HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(1_000 * (attempt + 1));
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError ?? new Error("NBA Stats request failed after retries.");
}

function firstResult(json: Record<string, unknown>): ResultSet | undefined {
  const record = json as {
    resultSets?: ResultSet[];
    resultSet?: ResultSet;
  };
  return record.resultSets?.[0] ?? record.resultSet;
}

function indexedRows(result: ResultSet): NbaRow[] {
  return result.rowSet.map((row) =>
    Object.fromEntries(result.headers.map((header, index) => [header, row[index]])),
  );
}

function numericValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getDelayMs(): number {
  const delayMs = Number(process.env.DELAY_MS ?? 350);
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 5_000) {
    throw new Error("DELAY_MS must be an integer between 0 and 5000.");
  }
  return delayMs;
}

async function getSeasonPlayers(season: string): Promise<NbaRow[]> {
  const url =
    `https://stats.nba.com/stats/commonallplayers?LeagueID=00&Season=${encodeURIComponent(season)}&IsOnlyCurrentSeason=1`;
  const result = firstResult(await fetchJson(url));
  if (!result) {
    throw new Error(`NBA Stats returned no player list for ${season}.`);
  }
  const players = indexedRows(result).filter((row) => String(row.PERSON_ID ?? ""));
  if (players.length < 50) {
    throw new Error(
      `NBA Stats returned only ${players.length} players for ${season}; refusing to apply an incomplete refresh.`,
    );
  }
  return players;
}

async function getBirthdate(playerId: string): Promise<string | null> {
  const url =
    `https://stats.nba.com/stats/commonplayerinfo?PlayerID=${encodeURIComponent(playerId)}`;
  const result = firstResult(await fetchJson(url));
  const row = result ? indexedRows(result)[0] : undefined;
  return typeof row?.BIRTHDATE === "string" ? row.BIRTHDATE.slice(0, 10) : null;
}

async function getPlayerGameLog(
  playerId: string,
  season: string,
  seasonType: string,
): Promise<NbaRow[]> {
  const url =
    `https://stats.nba.com/stats/playergamelog?PlayerID=${encodeURIComponent(playerId)}&Season=${encodeURIComponent(season)}&SeasonType=${encodeURIComponent(seasonType)}`;
  const result = firstResult(await fetchJson(url));
  if (!result) {
    throw new Error(`NBA Stats returned no ${seasonType} log for ${playerId} (${season}).`);
  }
  return indexedRows(result);
}

function getPlayerId(row: NbaRow): string {
  return String(row.PERSON_ID ?? "");
}

function buildPlayerRecords(
  currentSeasonRows: NbaRow[],
  previousSeasonRows: NbaRow[],
  birthdates: Map<string, string | null>,
  season: string,
): PlayerRecord[] {
  const records = new Map<string, PlayerRecord>();
  for (const row of previousSeasonRows) {
    const id = getPlayerId(row);
    records.set(id, {
      id,
      fullName: String(row.DISPLAY_FIRST_LAST ?? "").trim(),
      birthdate: birthdates.get(id) ?? null,
      isActive: false,
      draftYear: null,
      draftRound: null,
      draftNumber: null,
    });
  }
  for (const row of currentSeasonRows) {
    const id = getPlayerId(row);
    records.set(id, {
      id,
      fullName: String(row.DISPLAY_FIRST_LAST ?? "").trim(),
      birthdate: birthdates.get(id) ?? null,
      isActive: Number(row.ROSTERSTATUS) === 1,
      draftYear:
        String(row.FROM_YEAR ?? "") === season.slice(0, 4)
          ? Number(season.slice(0, 4))
          : null,
      draftRound: null,
      draftNumber: null,
    });
  }
  return [...records.values()].filter((player) => player.id && player.fullName);
}

export async function refreshNba() {
  loadEnvConfig(process.cwd());
  const { season, previousSeason } = getUpdateSeasons();
  const delayMs = getDelayMs();
  const dbPath =
    process.env.DATABASE_PATH ??
    path.resolve(process.cwd(), "data", "nba-milestones.sqlite");
  const db = new Database(dbPath);

  try {
    ensureSchema(db);
    db.pragma("foreign_keys = ON");
    const currentSeasonRows = await getSeasonPlayers(season);
    const previousSeasonRows = await getSeasonPlayers(previousSeason);
    const uniqueRows = new Map<string, NbaRow>();
    for (const row of [...previousSeasonRows, ...currentSeasonRows]) {
      uniqueRows.set(getPlayerId(row), row);
    }

    const getBirthdateFromDb = db
      .prepare("SELECT birthdate FROM players WHERE id = ?")
      .pluck();
    const birthdates = new Map<string, string | null>();
    let birthdaysFetched = 0;
    for (const playerId of uniqueRows.keys()) {
      const stored = getBirthdateFromDb.get(playerId) as string | null | undefined;
      if (stored) {
        birthdates.set(playerId, stored);
        continue;
      }
      const birthdate = await getBirthdate(playerId);
      birthdates.set(playerId, birthdate);
      birthdaysFetched++;
      await sleep(delayMs);
    }

    const players = buildPlayerRecords(
      currentSeasonRows,
      previousSeasonRows,
      birthdates,
      season,
    );
    const gameStats = new Map<string, GameStatRecord>();
    const games = new Map<string, GameRecord>();
    let requestsCompleted = 0;

    for (const [currentSeason, roster, seasonTypes] of [
      [previousSeason, previousSeasonRows, ["Regular Season", "Playoffs"]],
      [season, currentSeasonRows, ["Regular Season"]],
    ] as const) {
      const rosterById = new Map(roster.map((row) => [getPlayerId(row), row]));
      let completedInSeason = 0;
      for (const [playerId, row] of rosterById) {
        const birthdate = birthdates.get(playerId) ?? null;
        for (const seasonType of seasonTypes) {
          const logs = await getPlayerGameLog(playerId, currentSeason, seasonType);
          for (const game of logs) {
            const gameId = String(game.Game_ID ?? "");
            const gameDate = String(game.GAME_DATE ?? "");
            if (!gameId || !gameDate) {
              throw new Error(
                `NBA Stats returned a game without an ID or date for ${row.DISPLAY_FIRST_LAST} (${currentSeason}).`,
              );
            }
            games.set(gameId, { id: gameId, gameDate });
            const stat: GameStatRecord = {
              gameId,
              playerId,
              season: currentSeason,
              seasonType,
              minutes: String(game.MIN ?? ""),
              points: numericValue(game.PTS),
              rebounds: numericValue(game.REB),
              assists: numericValue(game.AST),
              blocks: numericValue(game.BLK),
              steals: numericValue(game.STL),
              ageAtGame: ageAt(birthdate, gameDate),
            };
            gameStats.set(`${gameId}:${playerId}`, stat);
          }
          requestsCompleted++;
          await sleep(delayMs);
        }
        completedInSeason++;
        if (completedInSeason % 50 === 0) {
          console.log(
            `${currentSeason}: fetched logs for ${completedInSeason}/${rosterById.size} players`,
          );
        }
      }
    }

    const upsertPlayer = db.prepare(`
      INSERT INTO players(
        id, full_name, birthdate, is_active, draft_year, draft_round, draft_number
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        full_name = excluded.full_name,
        is_active = excluded.is_active,
        birthdate = COALESCE(excluded.birthdate, players.birthdate),
        draft_year = COALESCE(excluded.draft_year, players.draft_year),
        draft_round = COALESCE(excluded.draft_round, players.draft_round),
        draft_number = COALESCE(excluded.draft_number, players.draft_number)
    `);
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
      db.prepare("UPDATE players SET is_active = 0").run();
      for (const player of players) {
        upsertPlayer.run(
          player.id,
          player.fullName,
          player.birthdate,
          player.isActive ? 1 : 0,
          player.draftYear,
          player.draftRound,
          player.draftNumber,
        );
      }
      for (const game of games.values()) {
        upsertGame.run(game.id, game.gameDate);
      }
      for (const stat of gameStats.values()) {
        upsertStat.run(
          stat.gameId,
          stat.playerId,
          stat.season,
          stat.seasonType,
          stat.minutes,
          stat.points,
          stat.rebounds,
          stat.assists,
          stat.blocks,
          stat.steals,
          stat.ageAtGame,
        );
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    const result = {
      season,
      previousSeason,
      players: players.length,
      birthdaysFetched,
      missingBirthdays: players.filter((player) => !player.birthdate).length,
      gamesUpserted: games.size,
      playerGameRowsUpserted: gameStats.size,
      previousSeasonRegularSeasonRows: [...gameStats.values()].filter(
        (stat) => stat.season === previousSeason && stat.seasonType === "Regular Season",
      ).length,
      previousSeasonPlayoffRows: [...gameStats.values()].filter(
        (stat) => stat.season === previousSeason && stat.seasonType === "Playoffs",
      ).length,
      currentSeasonRegularSeasonRows: [...gameStats.values()].filter(
        (stat) => stat.season === season && stat.seasonType === "Regular Season",
      ).length,
      nbaStatsRequests: requestsCompleted,
    };
    console.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    db.close();
  }
}

async function main() {
  await refreshNba();
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/refresh-nba.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
