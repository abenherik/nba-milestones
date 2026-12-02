const SEASON_PATTERN = /^(\d{4})-(\d{2})$/;

function seasonForStartYear(startYear: number): string {
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

export function getUpdateSeasons(
  env: { SEASON?: string; PREVIOUS_SEASON?: string } = {
    SEASON: process.env.SEASON,
    PREVIOUS_SEASON: process.env.PREVIOUS_SEASON,
  },
  now = new Date(),
) {
  const defaultStartYear =
    now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const season = env.SEASON ?? seasonForStartYear(defaultStartYear);
  const match = SEASON_PATTERN.exec(season);
  if (!match || Number(match[2]) !== (Number(match[1]) + 1) % 100) {
    throw new Error(`Invalid NBA season "${season}". Use YYYY-YY, such as 2026-27.`);
  }

  const startYear = Number(match[1]);
  const previousSeason =
    env.PREVIOUS_SEASON ?? seasonForStartYear(startYear - 1);
  const previousMatch = SEASON_PATTERN.exec(previousSeason);
  if (
    !previousMatch ||
    Number(previousMatch[1]) !== startYear - 1 ||
    Number(previousMatch[2]) !== startYear % 100
  ) {
    throw new Error(
      `PREVIOUS_SEASON must be the season before ${season} (for example 2025-26).`,
    );
  }

  return { season, previousSeason };
}

export function buildInsertStatement(
  table: string,
  columns: string[],
  rows: unknown[][],
  conflictColumns: string[],
  updateColumns: string[],
  preserveExistingOnNull: string[] = [],
) {
  if (rows.length === 0) throw new Error("Cannot build an empty insert statement.");
  if (rows.some((row) => row.length !== columns.length)) {
    throw new Error("Every insert row must match the column count.");
  }

  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const start = values.length;
    values.push(...row);
    return `(${row.map((_, index) => `$${start + index + 1}`).join(", ")})`;
  });
  const updates = updateColumns
    .map((column) =>
      preserveExistingOnNull.includes(column)
        ? `${column} = COALESCE(EXCLUDED.${column}, ${table}.${column})`
        : `${column} = EXCLUDED.${column}`,
    )
    .join(", ");

  return {
    text: `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${tuples.join(", ")} ON CONFLICT (${conflictColumns.join(", ")}) DO UPDATE SET ${updates}`,
    values,
  };
}
