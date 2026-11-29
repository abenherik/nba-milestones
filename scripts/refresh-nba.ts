import Database from "better-sqlite3";
import path from "node:path";
import { ageAt } from "../src/lib/age";
import { ensureSchema } from "../src/lib/schema";

const dbPath =
  process.env.DATABASE_PATH ??
  path.resolve(process.cwd(), "data", "nba-milestones.sqlite");
const season = process.env.SEASON ?? "2026-27";
const previousSeason = process.env.PREVIOUS_SEASON ?? "2025-26";
const delayMs = Number(process.env.DELAY_MS ?? 350);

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
      const response = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timeout);
      if (!response.ok) {
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await sleep(1_500 * (attempt + 1));
          continue;
        }
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      if (attempt < retries) await sleep(1_000 * (attempt + 1));
    }
  }
  throw lastError;
}

function firstResult(json: Record<string, unknown>) {
  const record = json as {
    resultSets?: Array<{ headers: string[]; rowSet: unknown[][] }>;
    resultSet?: { headers: string[]; rowSet: unknown[][] };
  };
  return record.resultSets?.[0] ?? record.resultSet;
}

function indexedRows(result: { headers: string[]; rowSet: unknown[][] }) {
  const indexes = Object.fromEntries(
    result.headers.map((header, index) => [header, index]),
  );
  return result.rowSet.map((row) =>
    Object.fromEntries(result.headers.map((header, index) => [header, row[index]])),
  ).map((row) => ({ row, indexes }));
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function main() {
const db = new Database(dbPath);
ensureSchema(db);
db.pragma("foreign_keys = ON");

const activeUrl =
  `https://stats.nba.com/stats/commonallplayers?LeagueID=00&Season=${encodeURIComponent(season)}&IsOnlyCurrentSeason=1`;
const activeJson = await fetchJson(activeUrl);
const activeResult = firstResult(activeJson);
if (!activeResult) throw new Error("NBA Stats returned no active-player result");
const players = indexedRows(activeResult);

const upsertPlayer = db.prepare(`
  INSERT INTO players(
    id, full_name, birthdate, is_active, draft_year, draft_round, draft_number
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    full_name = excluded.full_name,
    is_active = excluded.is_active,
    birthdate = COALESCE(players.birthdate, excluded.birthdate),
    draft_year = COALESCE(excluded.draft_year, players.draft_year),
    draft_round = COALESCE(excluded.draft_round, players.draft_round),
    draft_number = COALESCE(excluded.draft_number, players.draft_number)
`);

let playerCount = 0;
let draftCount = 0;
let gameStatCount = 0;

db.exec("BEGIN");
try {
  db.prepare("UPDATE players SET is_active = 0").run();
  for (const { row } of players) {
    const id = String(row.PERSON_ID ?? "");
    if (!id) continue;

    let birthdate: string | null =
      db.prepare("SELECT birthdate FROM players WHERE id = ?").pluck().get(id) as
        | string
        | null;
    if (!birthdate) {
      try {
        const infoJson = await fetchJson(
          `https://stats.nba.com/stats/commonplayerinfo?PlayerID=${encodeURIComponent(id)}`,
        );
        const infoResult = firstResult(infoJson);
        if (infoResult) {
          const info = indexedRows(infoResult)[0]?.row;
          birthdate =
            typeof info?.BIRTHDATE === "string"
              ? info.BIRTHDATE.slice(0, 10)
              : null;
        }
        await sleep(delayMs);
      } catch (error) {
        console.warn(`Missing birthday for ${row.DISPLAY_FIRST_LAST}: ${(error as Error).message}`);
      }
    }

    const draftYear = row.FROM_YEAR === season.slice(0, 4)
      ? Number(season.slice(0, 4))
      : null;
    upsertPlayer.run(
      id,
      String(row.DISPLAY_FIRST_LAST ?? "").trim(),
      birthdate,
      Number(row.ROSTERSTATUS) === 1 ? 1 : 0,
      draftYear,
      null,
      null,
    );
    playerCount++;
    if (draftYear) draftCount++;
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}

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

const seasons = [previousSeason, season];
for (const currentSeason of seasons) {
  for (const { row } of players) {
    const id = String(row.PERSON_ID ?? "");
    if (!id) continue;
    const birthdate =
      db.prepare("SELECT birthdate FROM players WHERE id = ?").pluck().get(id) as
        | string
        | null;

    try {
      const url =
        `https://stats.nba.com/stats/playergamelog?PlayerID=${encodeURIComponent(id)}&Season=${encodeURIComponent(currentSeason)}&SeasonType=Regular%20Season`;
      const json = await fetchJson(url);
      const result = firstResult(json);
      if (!result) throw new Error("No game-log result");
      const gameRows = indexedRows(result);

      db.exec("BEGIN");
      try {
        for (const { row: game } of gameRows) {
          const gameId = String(game.Game_ID ?? "");
          if (!gameId) continue;
          const gameDate = String(game.GAME_DATE ?? "");
          upsertGame.run(gameId, gameDate);
          upsertStat.run(
            gameId,
            id,
            currentSeason,
            "Regular Season",
            String(game.MIN ?? ""),
            number(game.PTS),
            number(game.REB),
            number(game.AST),
            number(game.BLK),
            number(game.STL),
            ageAt(birthdate, gameDate),
          );
          gameStatCount++;
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      await sleep(delayMs);
    } catch (error) {
      console.warn(
        `Game log failed for ${row.DISPLAY_FIRST_LAST} (${id}) ${currentSeason}: ${(error as Error).message}`,
      );
    }
  }
  console.log(`Refreshed regular-season logs for ${currentSeason}`);
}

db.close();
console.log(
  JSON.stringify({
    season,
    previousSeason,
    players: playerCount,
    draftPlayers: draftCount,
    gameStatsUpserted: gameStatCount,
  }),
);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
