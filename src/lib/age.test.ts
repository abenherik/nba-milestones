import { describe, expect, it } from "vitest";
import { ageAt, parseYmd } from "./age";

describe("ageAt", () => {
  it("returns the age before the player's birthday", () => {
    expect(ageAt("1990-06-15", "2009-06-14")).toBe(18);
  });

  it("returns the age on the player's birthday", () => {
    expect(ageAt("1990-06-15", "2009-06-15")).toBe(19);
  });

  it("accepts NBA Stats named dates", () => {
    expect(parseYmd("Jun 15, 1990")).toEqual({
      year: 1990,
      month: 6,
      day: 15,
    });
  });

  it("returns null for missing or invalid birthdays", () => {
    expect(ageAt(null, "2009-06-15")).toBeNull();
    expect(ageAt("unknown", "2009-06-15")).toBeNull();
  });
});
