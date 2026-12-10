import { beforeEach, describe, expect, it } from "vitest";
import { getDatabase } from "./database";
import { getBeforeAge } from "./leaderboards";
import { ensureSchema } from "./schema";
import { getMilestoneLeaderboard, getWatchlistMilestones, MILESTONE_PRESETS } from "./milestones";

beforeEach(() => {
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = ":memory:";
  const db = getDatabase();
  db.exec(`
    DROP TABLE IF EXISTS season_stat_adjustments;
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
    ["game-5", "1", "Regular Season", 19, 5, 5, 0, 0],
    ["game-6", "1", "Regular Season", 20, 4, 5, 0, 0],
  ] as const;
  games.forEach(([gameId, playerId, seasonType, points, rebounds, assists, blocks, steals]) => {
    insertGame.run(gameId, "2024-01-01");
    insertStats.run(gameId, playerId, seasonType, points, rebounds, assists, blocks, steals, 19);
  });
});

describe("milestone rankings", () => {
  it("returns before-age ranks and distance to the next rank using regular-season stats", async () => {
    const stats = await getWatchlistMilestones("1", [20]);
    const points = stats.find((stat) => stat.leaderboard === "points before age 20");
    const pointsAndRebounds = stats.find(
      (stat) => stat.leaderboard === "20+pts 10+reb before age 20",
    );
    const pointsAndFiveRebounds = stats.find(
      (stat) => stat.leaderboard === "20+pts 5+reb before age 20",
    );

    expect(points).toMatchObject({
      category: "totals",
      rank: 2,
      value: 59,
      nextRank: { needed: 2, rank: 1, player: "Player Two" },
    });
    expect(pointsAndRebounds).toMatchObject({
      category: "games",
      rank: 2,
      value: 1,
      nextRank: { needed: 2, rank: 1, player: "Player Two" },
    });
    expect(pointsAndFiveRebounds).toMatchObject({
      category: "games",
      rank: 2,
      value: 1,
      nextRank: { needed: 2, rank: 1, player: "Player Two" },
    });
  });

  it("supports the double-double leaderboard preset", async () => {
    const doubleDoubles = MILESTONE_PRESETS.find((preset) => preset.key === "dd");
    if (!doubleDoubles) throw new Error("Expected double-double preset is missing.");

    const rows = await getMilestoneLeaderboard(doubleDoubles, 20);
    expect(rows[0]).toMatchObject({ playerId: "2", value: 2 });
  });

  it("counts the 20+ point 5+ stat combinations and removes duplicate rebound presets", async () => {
    const rebounds = MILESTONE_PRESETS.find((preset) => preset.key === "p20r5");
    const assists = MILESTONE_PRESETS.find((preset) => preset.key === "p20a5");
    const reboundsAndAssists = MILESTONE_PRESETS.find((preset) => preset.key === "p20a5r5");
    if (!rebounds || !assists || !reboundsAndAssists) {
      throw new Error("Expected 20+ point 5+ stat presets are missing.");
    }

    const reboundRows = await getMilestoneLeaderboard(rebounds, 20);
    const assistRows = await getMilestoneLeaderboard(assists, 20);
    const combinedRows = await getMilestoneLeaderboard(reboundsAndAssists, 20);
    const combinedWithPlayoffs = await getMilestoneLeaderboard(reboundsAndAssists, 20, true);

    expect(reboundRows.map(({ playerId, value }) => [playerId, value])).toEqual([
      ["2", 2],
      ["1", 1],
    ]);
    expect(assistRows.map(({ playerId, value }) => [playerId, value])).toEqual([
      ["2", 2],
      ["1", 1],
    ]);
    expect(combinedRows.map(({ playerId, value }) => [playerId, value])).toEqual([["2", 2]]);
    expect(combinedWithPlayoffs[0]).toMatchObject({ playerId: "2", value: 3 });
    expect(MILESTONE_PRESETS.map(({ key }) => key)).not.toEqual(
      expect.arrayContaining(["g20r10", "g30r10", "g40r10"]),
    );
  });

  it("includes every leaderboard milestone preset in watchlist progress", async () => {
    const db = getDatabase();
    db.prepare(
      "INSERT INTO players(id, full_name, birthdate, is_active) VALUES (?, ?, ?, ?)",
    ).run("3", "Player Three", "2005-01-01", 1);
    db.prepare("INSERT INTO games(id, game_date) VALUES (?, ?)").run("game-7", "2024-01-01");
    db.prepare(`
      INSERT INTO game_stats(
        game_id, player_id, season_type, points, rebounds, assists, blocks, steals, age_at_game
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("game-7", "3", "Regular Season", 50, 10, 10, 5, 5, 19);

    const stats = await getWatchlistMilestones("3", [20]);
    const milestoneKeys = stats
      .filter((stat) => stat.category === "games")
      .map((stat) => stat.metric)
      .sort();

    expect(milestoneKeys).toEqual(MILESTONE_PRESETS.map(({ key }) => key).sort());
  });

  it("applies historical season steals adjustments to leaderboards and watchlist totals", async () => {
    const db = getDatabase();
    db.prepare(`
      INSERT INTO season_stat_adjustments(
        player_id, season, season_type, metric, age_at_season, value_delta
      ) VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)
    `).run(
      "1", "2023-24", "Regular Season", "steals", 19, 7,
      "1", "2023-24", "Playoffs", "steals", 19, 2,
    );

    const leaderboard = await getBeforeAge("steals", 20);
    expect(leaderboard[0]).toMatchObject({ playerId: "1", value: 7 });
    const leaderboardWithPlayoffs = await getBeforeAge("steals", 20, true);
    expect(leaderboardWithPlayoffs[0]).toMatchObject({ playerId: "1", value: 9 });

    const watchlist = await getWatchlistMilestones("1", [20]);
    expect(watchlist.find((stat) => stat.leaderboard === "steals before age 20")).toMatchObject({
      category: "totals",
      value: 7,
    });
  });
});
