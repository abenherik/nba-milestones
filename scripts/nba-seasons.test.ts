import { describe, expect, it } from "vitest";
import { buildInsertStatement, getUpdateSeasons } from "./nba-seasons";

describe("NBA update seasons", () => {
  it("chooses the season spanning the current date and its predecessor", () => {
    expect(
      getUpdateSeasons({}, new Date("2026-12-01T12:00:00Z")),
    ).toEqual({ season: "2026-27", previousSeason: "2025-26" });
    expect(
      getUpdateSeasons({}, new Date("2027-06-30T12:00:00Z")),
    ).toEqual({ season: "2026-27", previousSeason: "2025-26" });
    expect(
      getUpdateSeasons({}, new Date("2027-07-01T12:00:00Z")),
    ).toEqual({ season: "2027-28", previousSeason: "2026-27" });
  });

  it("rejects a previous season that is not adjacent", () => {
    expect(() =>
      getUpdateSeasons(
        { SEASON: "2026-27", PREVIOUS_SEASON: "2024-25" },
        new Date("2026-12-01T12:00:00Z"),
      ),
    ).toThrow("PREVIOUS_SEASON must be the season before 2026-27");
  });
});

describe("delta insert statements", () => {
  it("uses parameterized values and updates conflicts without replacing the table", () => {
    const statement = buildInsertStatement(
      "players",
      ["id", "full_name", "is_active"],
      [
        ["1", "Player One", true],
        ["2", "Player Two", false],
      ],
      ["id"],
      ["full_name", "is_active"],
    );

    expect(statement.text).toContain(
      "ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, is_active = EXCLUDED.is_active",
    );
    expect(statement.text).not.toContain("TRUNCATE");
    expect(statement.values).toEqual([
      "1",
      "Player One",
      true,
      "2",
      "Player Two",
      false,
    ]);
  });

  it("rejects rows with a mismatched column count", () => {
    expect(() =>
      buildInsertStatement("players", ["id", "full_name"], [["1"]], ["id"], ["full_name"]),
    ).toThrow("Every insert row must match the column count.");
  });
});
