import { beforeEach, describe, expect, it } from "vitest";
import { getDatabase, queryRows } from "./database";
import { ensureSchema } from "./schema";

describe("queryRows", () => {
  beforeEach(() => {
    process.env.DATABASE_PATH = ":memory:";
    const db = getDatabase();
    db.exec(`
      DROP TABLE IF EXISTS game_stats;
      DROP TABLE IF EXISTS games;
      DROP TABLE IF EXISTS watchlist_items;
      DROP TABLE IF EXISTS app_metadata;
      DROP TABLE IF EXISTS players;
    `);
    ensureSchema(db);
  });

  it("binds PostgreSQL-style parameters with the local SQLite adapter", async () => {
    const rows = await queryRows<{ playerId: string }>(
      "SELECT $1 AS playerId",
      ["2544"],
    );
    expect(rows).toEqual([{ playerId: "2544" }]);
  });

  it("runs idempotent writes through the shared query adapter", async () => {
    const db = getDatabase();
    db.prepare("INSERT INTO players(id, full_name) VALUES (?, ?)").run("1", "Test");
    await queryRows(`
      INSERT INTO watchlist_items(user_key, player_id)
      VALUES ($1, $2)
      ON CONFLICT (user_key, player_id) DO NOTHING
    `, ["test-user", "1"]);
    await queryRows(`
      INSERT INTO watchlist_items(user_key, player_id)
      VALUES ($1, $2)
      ON CONFLICT (user_key, player_id) DO NOTHING
    `, ["test-user", "1"]);

    const rows = await queryRows<{ count: number }>(
      "SELECT COUNT(*) AS count FROM watchlist_items WHERE user_key = $1",
      ["test-user"],
    );
    expect(rows[0].count).toBe(1);
  });

  it("stores the last successful game-log refresh timestamp", async () => {
    const updatedAt = "2026-12-12T19:19:01.928Z";
    await queryRows(`
      INSERT INTO app_metadata(key, value)
      VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, ["game_logs_last_updated", updatedAt]);
    const refreshedAt = "2026-12-13T08:19:01.928Z";
    await queryRows(`
      INSERT INTO app_metadata(key, value)
      VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, ["game_logs_last_updated", refreshedAt]);

    const rows = await queryRows<{ value: string }>(
      "SELECT value FROM app_metadata WHERE key = $1",
      ["game_logs_last_updated"],
    );
    expect(rows).toEqual([{ value: refreshedAt }]);
  });
});
