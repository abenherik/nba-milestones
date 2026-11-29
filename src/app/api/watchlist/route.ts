import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { queryRows } from "@/lib/database";
import {
  resolveWatchlistIdentity,
  setWatchlistIdentityCookie,
} from "@/lib/watchlist-identity";

const bodySchema = z.object({ playerId: z.string().regex(/^\d+$/, "Invalid player ID") });

export async function GET(request: NextRequest) {
  const identity = resolveWatchlistIdentity(request);
  const items = await queryRows(`
    SELECT w.player_id AS "playerId", p.full_name AS "playerName",
           p.birthdate AS "birthdate", p.is_active AS "isActive"
    FROM watchlist_items w
    JOIN players p ON p.id = w.player_id
    WHERE w.user_key = $1
    ORDER BY w.created_at DESC
  `, [identity.userKey]);
  const response = NextResponse.json({ items });
  setWatchlistIdentityCookie(response, identity.token);
  return response;
}

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const identity = resolveWatchlistIdentity(request);
  const player = await queryRows("SELECT id FROM players WHERE id = $1", [parsed.data.playerId]);
  if (!player) {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
  await queryRows(`
    INSERT INTO watchlist_items(user_key, player_id)
    VALUES ($1, $2)
    ON CONFLICT (user_key, player_id) DO NOTHING
  `, [identity.userKey, parsed.data.playerId]);
  const response = NextResponse.json({ ok: true, playerId: parsed.data.playerId });
  setWatchlistIdentityCookie(response, identity.token);
  return response;
}

export async function DELETE(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const identity = resolveWatchlistIdentity(request);
  await queryRows(`
    DELETE FROM watchlist_items WHERE user_key = $1 AND player_id = $2
  `, [identity.userKey, parsed.data.playerId]);
  const response = NextResponse.json({ ok: true, playerId: parsed.data.playerId });
  setWatchlistIdentityCookie(response, identity.token);
  return response;
}
