import { describe, expect, it, vi } from "vitest";

vi.mock("./database", () => ({
  queryRows: vi.fn().mockResolvedValue([]),
}));

import { queryRows } from "./database";
import { getBeforeAge } from "./leaderboards";

describe("getBeforeAge", () => {
  it("uses PostgreSQL-compatible positional parameters", async () => {
    await getBeforeAge("points", 25);

    expect(queryRows).toHaveBeenCalledWith(
      expect.stringContaining("s.age_at_game < $1"),
      [25],
    );
    expect(queryRows).toHaveBeenCalledWith(
      expect.stringContaining("ORDER BY value DESC, p.full_name ASC"),
      [25],
    );
  });
});
