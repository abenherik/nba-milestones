CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  birthdate TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  draft_year INTEGER,
  draft_round INTEGER,
  draft_number INTEGER
);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  game_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_stats (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  season TEXT,
  season_type TEXT,
  minutes TEXT,
  points INTEGER NOT NULL DEFAULT 0,
  rebounds INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  blocks INTEGER NOT NULL DEFAULT 0,
  steals INTEGER NOT NULL DEFAULT 0,
  age_at_game INTEGER,
  PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS watchlist_items (
  user_key TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_key, player_id)
);

CREATE INDEX IF NOT EXISTS idx_game_stats_player ON game_stats(player_id);
CREATE INDEX IF NOT EXISTS idx_game_stats_season_type ON game_stats(season_type);
CREATE INDEX IF NOT EXISTS idx_game_stats_age ON game_stats(age_at_game);
CREATE INDEX IF NOT EXISTS idx_game_stats_season ON game_stats(season, season_type);
