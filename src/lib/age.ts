export function parseYmd(value: string | null | undefined): {
  year: number;
  month: number;
  day: number;
} | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
  }

  const named = value.match(/^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})$/);
  if (!named) return null;
  const months: Record<string, number> = {
    Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
    Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
  };
  const month = months[named[1]];
  if (!month) return null;
  return { year: Number(named[3]), month, day: Number(named[2]) };
}

export function ageAt(birthdate: string | null | undefined, gameDate: string): number | null {
  const birth = parseYmd(birthdate);
  const game = parseYmd(gameDate);
  if (!birth || !game) return null;
  let age = game.year - birth.year;
  if (
    game.month < birth.month ||
    (game.month === birth.month && game.day < birth.day)
  ) {
    age -= 1;
  }
  return age;
}

export function getBirthdayCountdown(
  birthdate: string | null | undefined,
  today = new Date(),
): { nextAge: number; daysUntil: number } | null {
  const birth = parseYmd(birthdate);
  if (!birth || Number.isNaN(today.getTime())) return null;

  const validBirthday = new Date(Date.UTC(2000, birth.month - 1, birth.day));
  if (
    validBirthday.getUTCMonth() !== birth.month - 1 ||
    validBirthday.getUTCDate() !== birth.day
  ) {
    return null;
  }

  const todayTimestamp = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  let nextBirthdayYear = today.getUTCFullYear();
  let nextBirthdayTimestamp = Date.UTC(
    nextBirthdayYear,
    birth.month - 1,
    birth.day,
  );

  if (nextBirthdayTimestamp < todayTimestamp) {
    nextBirthdayYear++;
    nextBirthdayTimestamp = Date.UTC(
      nextBirthdayYear,
      birth.month - 1,
      birth.day,
    );
  }

  return {
    nextAge: nextBirthdayYear - birth.year,
    daysUntil: (nextBirthdayTimestamp - todayTimestamp) / 86_400_000,
  };
}
