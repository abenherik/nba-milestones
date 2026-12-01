import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ageAt } from "@/lib/age";
import { queryRows } from "@/lib/database";
import { getWatchlistMilestones } from "@/lib/milestones";

export const runtime = "nodejs";

const querySchema = z.object({
  playerId: z.string().regex(/^\d+$/),
  view: z.enum(["watchlist"]).optional(),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const players = await queryRows<{ birthdate: string | null }>(
    "SELECT birthdate FROM players WHERE id = $1 LIMIT 1",
    [parsed.data.playerId],
  );
  const player = players[0];
  if (!player) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const currentAge = ageAt(player.birthdate, today);
  const ages = currentAge === null || currentAge < 0
    ? [21, 22, 23, 24, 25]
    : Array.from({ length: 5 }, (_, index) => currentAge + index + 1)
      .filter((age) => age <= 40);
  const inHuntStats = await getWatchlistMilestones(parsed.data.playerId, ages);

  return NextResponse.json({ currentAge, ages, inHuntStats });
}
