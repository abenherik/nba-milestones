import { describe, expect, it } from "vitest";
import { ageAt, getBirthdayCountdown, parseYmd } from "./age";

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

describe("getBirthdayCountdown", () => {
  it("counts down to an upcoming birthday and the age they will turn", () => {
    expect(
      getBirthdayCountdown("2000-12-05", new Date("2026-12-02T12:00:00Z")),
    ).toEqual({ nextAge: 26, daysUntil: 3 });
  });

  it("shows zero days on the birthday", () => {
    expect(
      getBirthdayCountdown("2000-12-02", new Date("2026-12-02T12:00:00Z")),
    ).toEqual({ nextAge: 26, daysUntil: 0 });
  });

  it("counts toward next year's birthday after this year's has passed", () => {
    expect(
      getBirthdayCountdown("2000-12-01", new Date("2026-12-02T12:00:00Z")),
    ).toEqual({ nextAge: 27, daysUntil: 364 });
  });

  it("uses March 1 for a February 29 birthday in non-leap years", () => {
    expect(
      getBirthdayCountdown("2000-02-29", new Date("2025-02-28T12:00:00Z")),
    ).toEqual({ nextAge: 25, daysUntil: 1 });
  });

  it("returns null for missing or invalid birthdays", () => {
    expect(getBirthdayCountdown(null)).toBeNull();
    expect(
      getBirthdayCountdown("2000-02-31", new Date("2026-12-02T12:00:00Z")),
    ).toBeNull();
  });
});
