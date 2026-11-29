import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { ageAt } from "../src/lib/age";
import { ensureSchema } from "../src/lib/schema";

const sourcePath =
  process.env.SOURCE_DATABASE ??
  path.resolve(process.cwd(), "..", "archive", "app-source.sqlite");
const destinationPath =
  process.env.DATABASE_PATH ??
  path.resolve(process.cwd(), "data", "nba-milestones.sqlite");

fs.mkdirSync(path.dirname(destinationPath), { recursive: true });

const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
const destination = new Database(destinationPath);

ensureSchema(destination);
destination.exec("BEGIN");

try {
  destination.prepare("DELETE FROM game_stats").run();
  destination.prepare("DELETE FROM games").run();
  destination.prepare("DELETE FROM players").run();

  const insertPlayer = destination.prepare(`
    INSERT INTO players(id, full_name, birthdate, is_active)
    VALUES (@id, @full_name, @birthdate, @is_active)
  `);
  const insertPlayerMany = source.prepare(`
    SELECT id, full_name, birthdate, is_active FROM players
  `).iterate();
  let playerCount = 0;
  for (const player of insertPlayerMany as Iterable<{
    id: string;
    full_name: string;
    birthdate: string | null;
    is_active: number | null;
  }>) {
    insertPlayer.run({
      id: player.id,
      full_name: player.full_name,
      birthdate: player.birthdate,
      is_active: player.is_active === 1 ? 1 : 0,
    });
    playerCount++;
  }

  const insertGame = destination.prepare(`
    INSERT INTO games(id, game_date) VALUES (?, ?)
  `);
  const insertGameStats = destination.prepare(`
    INSERT INTO game_stats(
      game_id, player_id, season, season_type, minutes,
      points, rebounds, assists, blocks, steals, age_at_game
    ) VALUES (
      @game_id, @player_id, @season, @season_type, @minutes,
      @points, @rebounds, @assists, @blocks, @steals, @age_at_game
    )
  `);

  const birthdates = new Map(
    (
      destination.prepare("SELECT id, birthdate FROM players").all() as Array<{
        id: string;
        birthdate: string | null;
      }>
    ).map((row) => [row.id, row.birthdate]),
  );
  const insertGameRows = source.prepare(`
    SELECT ps.game_id, ps.player_id, ps.season, ps.season_type,
           ps.minutes, ps.points, ps.rebounds, ps.assists, ps.blocks, ps.steals,
           g.game_date
    FROM player_stats ps
    JOIN games g ON g.game_id = ps.game_id
  `).iterate();

  let gameCount = 0;
  let statCount = 0;
  const seenGames = new Set<string>();
  for (const row of insertGameRows as Iterable<{
    game_id: string;
    player_id: string;
    season: string | null;
    season_type: string | null;
    minutes: string | null;
    points: number | null;
    rebounds: number | null;
    assists: number | null;
    blocks: number | null;
    steals: number | null;
    game_date: string;
  }>) {
    if (!seenGames.has(row.game_id)) {
      insertGame.run(row.game_id, row.game_date);
      seenGames.add(row.game_id);
      gameCount++;
    }
    insertGameStats.run({
      game_id: row.game_id,
      player_id: row.player_id,
      season: row.season,
      season_type: row.season_type,
      minutes: row.minutes,
      points: row.points ?? 0,
      rebounds: row.rebounds ?? 0,
      assists: row.assists ?? 0,
      blocks: row.blocks ?? 0,
      steals: row.steals ?? 0,
      age_at_game: ageAt(birthdates.get(row.player_id), row.game_date),
    });
    statCount++;
  }

  destination.exec("COMMIT");
  console.log(
    JSON.stringify({
      source: sourcePath,
      destination: destinationPath,
      players: playerCount,
      games: gameCount,
      gameStats: statCount,
    }),
  );
} catch (error) {
  destination.exec("ROLLBACK");
  throw error;
} finally {
  destination.close();
  source.close();
}
