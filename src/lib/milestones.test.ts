import { beforeEach, describe, expect, it } from "vitest";
import { getDatabase } from "./database";
import { ensureSchema } from "./schema";
import { getMilestoneLeaderboard, getWatchlistMilestones, MILESTONE_PRESETS } from "./milestones";

beforeEach(() => {
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = ":memory:";
  const db = getDatabase();
  db.exec(`
    DROP TABLE IF EXISTS game_stats;
    DROP TABLE IF EXISTS games;
    DROP TABLE IF EXISTS watchlist_items;
    DROP TABLE IF EXISTS players;
  `);
  ensureSchema(db);

  const insertPlayer = db.prepare(
    "INSERT INTO players(id, full_name, birthdate, is_active) VALUES (?, ?, ?, ?)",
  );
  insertPlayer.run("1", "Player One", "2005-01-01", 1);
  insertPlayer.run("2", "Player Two", "2004-01-01", 1);

  const insertGame = db.prepare("INSERT INTO games(id, game_date) VALUES (?, ?)");
  const insertStats = db.prepare(`
    INSERT INTO game_stats(game_id, player_id, season_type, points, rebounds, assists, blocks, steals, age_at_game)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const games = [
    ["game-1", "1", "Regular Season", 20, 10, 2, 0, 0],
    ["game-2", "2", "Regular Season", 30, 10, 10, 0, 0],
    ["game-3", "2", "Regular Season", 30, 10, 10, 0, 0],
    ["game-4", "2", "Playoffs", 500, 10, 10, 0, 0],
  ] as const;
  games.forEach(([gameId, playerId, seasonType, points, rebounds, assists, blocks, steals]) => {
    insertGame.run(gameId, "2024-01-01");
    insertStats.run(gameId, playerId, seasonType, points, rebounds, assists, blocks, steals, 19);
  });
});

describe("watchlist milestone rankings", () => {
  it("returns before-age ranks and distance to the next rank using regular-season stats", async () => {
    const stats = await getWatchlistMilestones("1", [20]);
    const points = stats.find((stat) => stat.leaderboard === "points before age 20");
    const pointsAndRebounds = stats.find(
      (stat) => stat.leaderboard === "20+pts 10+reb before age 20",
    );

    expect(points).toMatchObject({
      category: "totals",
      rank: 2,
      value: 20,
      nextRank: { needed: 41, rank: 1, player: "Player Two" },
    });
    expect(pointsAndRebounds).toMatchObject({
      category: "games",
      rank: 2,
      value: 1,
      nextRank: { needed: 2, rank: 1, player: "Player Two" },
    });
  });

  it("supports the original double-double and minimum-game leaderboard presets", async () => {
    const doubleDoubles = MILESTONE_PRESETS.find((preset) => preset.key === "dd");
    const minimumGames = MILESTONE_PRESETS.find((preset) => preset.key === "g20r10");
    if (!doubleDoubles || !minimumGames) throw new Error("Expected milestone presets are missing.");

    const rows = await getMilestoneLeaderboard(doubleDoubles, 20);
    const qualifyingGames = await getMilestoneLeaderboard(minimumGames, 20);

    expect(rows[0]).toMatchObject({ playerId: "2", value: 2 });
    expect(qualifyingGames).toEqual([]);
  });
});
