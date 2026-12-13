import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

let database: Database.Database | undefined;
let pool: pg.Pool | undefined;

export async function queryRows<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (process.env.DATABASE_URL) {
    pool ??= new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
    });
    const result = await pool.query<T>(sql, params);
    return result.rows;
  }

  const sqliteSql = sql.replace(/\$\d+/g, "?");
  const statement = getDatabase().prepare(sqliteSql);
  if (/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
    statement.run(...params);
    return [];
  }
  return statement.all(...params) as T[];
}

export function getDatabase(): Database.Database {
  if (database) return database;

  const dbPath =
    process.env.DATABASE_PATH ??
    path.join(process.cwd(), "data", "nba-milestones.sqlite");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  database = new Database(dbPath);
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.pragma("synchronous = NORMAL");
  database.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);
  return database;
}
