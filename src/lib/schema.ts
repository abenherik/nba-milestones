import type Database from "better-sqlite3";

export function ensureSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      birthdate TEXT,
      is_active INTEGER NOT NULL DEFAULT 0,
      draft_year INTEGER,
      draft_round INTEGER,
      draft_number INTEGER
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      game_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_stats (
      game_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      season TEXT,
      season_type TEXT,
      minutes TEXT,
      points INTEGER NOT NULL DEFAULT 0,
      rebounds INTEGER NOT NULL DEFAULT 0,
      assists INTEGER NOT NULL DEFAULT 0,
      blocks INTEGER NOT NULL DEFAULT 0,
      steals INTEGER NOT NULL DEFAULT 0,
      age_at_game INTEGER,
      PRIMARY KEY (game_id, player_id),
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS season_stat_adjustments (
      player_id TEXT NOT NULL,
      season TEXT NOT NULL,
      season_type TEXT NOT NULL,
      metric TEXT NOT NULL,
      age_at_season INTEGER NOT NULL,
      value_delta INTEGER NOT NULL,
      PRIMARY KEY (player_id, season, season_type, metric),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS watchlist_items (
      user_key TEXT NOT NULL DEFAULT 'local',
      player_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      PRIMARY KEY (user_key, player_id),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_game_stats_player ON game_stats(player_id);
    CREATE INDEX IF NOT EXISTS idx_game_stats_season_type ON game_stats(season_type);
    CREATE INDEX IF NOT EXISTS idx_game_stats_age ON game_stats(age_at_game);
    CREATE INDEX IF NOT EXISTS idx_season_stat_adjustments_age
      ON season_stat_adjustments(metric, season_type, age_at_season);
  `);

  const playerColumns = db.prepare("PRAGMA table_info(players)").all() as Array<{ name: string }>;
  const columnNames = new Set(playerColumns.map((column) => column.name));
  for (const [name, definition] of [
    ["draft_year", "INTEGER"],
    ["draft_round", "INTEGER"],
    ["draft_number", "INTEGER"],
  ]) {
    if (!columnNames.has(name)) {
      db.exec(`ALTER TABLE players ADD COLUMN ${name} ${definition}`);
    }
  }
}
