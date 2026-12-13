import Database from "better-sqlite3";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must point to the hosted PostgreSQL database.");
}
if (!process.argv.includes("--confirm-full-replace")) {
  throw new Error(
    "This is a full replacement import and can erase watchlists. For routine updates use npm run update:nba. To intentionally replace all hosted data, pass --confirm-full-replace.",
  );
}

const sourcePath =
  process.env.SOURCE_DATABASE ??
  path.resolve(process.cwd(), "data", "nba-milestones.sqlite");
const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
const pool = new pg.Pool({ connectionString, max: 2 });
const schema = fs.readFileSync(
  path.resolve(process.cwd(), "migrations", "001_initial.sql"),
  "utf8",
);

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

function insertStatement(table: string, columns: string[], rows: unknown[][]) {
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const start = values.length;
    values.push(...row);
    return `(${row.map((_, index) => `$${start + index + 1}`).join(", ")})`;
  });
  return {
    text: `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${tuples.join(", ")}`,
    values,
  };
}

async function main() {
  const connection = await pool.connect();
  try {
    await connection.query(schema);
    await connection.query("BEGIN");

    await connection.query("TRUNCATE game_stats, games, players CASCADE");

    const players = source.prepare(`
      SELECT id, full_name, birthdate, is_active, draft_year, draft_round, draft_number
      FROM players
    `).all() as Array<{
      id: string;
      full_name: string;
      birthdate: string | null;
      is_active: number | null;
      draft_year: number | null;
      draft_round: number | null;
      draft_number: number | null;
    }>;

    for (const batch of chunks(players, 500)) {
      const statement = insertStatement(
        "players",
        ["id", "full_name", "birthdate", "is_active", "draft_year", "draft_round", "draft_number"],
        batch.map((player) => [
          player.id,
          player.full_name,
          player.birthdate?.slice(0, 10) ?? null,
          player.is_active === 1,
          player.draft_year,
          player.draft_round,
          player.draft_number,
        ]),
      );
      await connection.query(statement.text, statement.values);
    }

    const games = source.prepare("SELECT id, game_date FROM games").all() as Array<{
      id: string;
      game_date: string;
    }>;
    for (const batch of chunks(games, 500)) {
      const statement = insertStatement(
        "games",
        ["id", "game_date"],
        batch.map((game) => [game.id, game.game_date]),
      );
      await connection.query(statement.text, statement.values);
    }

    const gameStats = source.prepare(`
      SELECT game_id, player_id, season, season_type, minutes,
             points, rebounds, assists, blocks, steals, age_at_game
      FROM game_stats
    `).iterate() as Iterable<{
      game_id: string;
      player_id: string;
      season: string | null;
      season_type: string | null;
      minutes: string | null;
      points: number;
      rebounds: number;
      assists: number;
      blocks: number;
      steals: number;
      age_at_game: number | null;
    }>;

    let batch: unknown[][] = [];
    let statsImported = 0;
    for (const stat of gameStats) {
      batch.push([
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
      ]);
      if (batch.length === 500) {
        const statement = insertStatement(
          "game_stats",
          [
            "game_id", "player_id", "season", "season_type", "minutes",
            "points", "rebounds", "assists", "blocks", "steals", "age_at_game",
          ],
          batch,
        );
        await connection.query(statement.text, statement.values);
        statsImported += batch.length;
        batch = [];
        if (statsImported % 25_000 === 0) {
          const count = source.prepare("SELECT COUNT(*) AS count FROM game_stats").get() as {
            count: number;
          };
          console.log(`Imported ${statsImported} / ${count.count} game records`);
        }
      }
    }
    if (batch.length) {
      const statement = insertStatement(
        "game_stats",
        [
          "game_id", "player_id", "season", "season_type", "minutes",
          "points", "rebounds", "assists", "blocks", "steals", "age_at_game",
        ],
        batch,
      );
      await connection.query(statement.text, statement.values);
      statsImported += batch.length;
    }

    await connection.query(`
      INSERT INTO app_metadata(key, value)
      VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, ["game_logs_last_updated", new Date().toISOString()]);

    await connection.query("COMMIT");
    console.log(JSON.stringify({
      players: players.length,
      games: games.length,
      gameStats: statsImported,
    }));
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  } finally {
    connection.release();
    await pool.end();
    source.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
