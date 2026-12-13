import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { queryRows } from "@/lib/database";
import {
  resolveWatchlistIdentity,
  setWatchlistIdentityCookie,
} from "@/lib/watchlist-identity";

const bodySchema = z.object({ playerId: z.string().regex(/^\d+$/, "Invalid player ID") });

type WatchlistResponseRow =
  | {
      kind: "item";
      playerId: string;
      playerName: string;
      birthdate: string | null;
      isActive: boolean | number;
      createdAt: string | Date;
      lastUpdated: null;
    }
  | {
      kind: "metadata";
      playerId: null;
      playerName: null;
      birthdate: null;
      isActive: null;
      createdAt: null;
      lastUpdated: string;
    };

export async function GET(request: NextRequest) {
  const identity = resolveWatchlistIdentity(request);
  const rows = await queryRows<WatchlistResponseRow>(`
    WITH entries AS (
      SELECT 'item' AS kind,
             w.player_id AS "playerId",
             p.full_name AS "playerName",
             p.birthdate AS "birthdate",
             p.is_active AS "isActive",
             w.created_at AS "createdAt",
             NULL AS "lastUpdated"
      FROM watchlist_items w
      JOIN players p ON p.id = w.player_id
      WHERE w.user_key = $1
      UNION ALL
      SELECT 'metadata', NULL, NULL, NULL, NULL, NULL, value
      FROM app_metadata
      WHERE key = $2
    )
    SELECT kind, "playerId", "playerName", birthdate, "isActive", "createdAt", "lastUpdated"
    FROM entries
    ORDER BY "createdAt" DESC
  `, [identity.userKey, "game_logs_last_updated"]);
  const items = rows.flatMap((row) =>
    row.kind === "item"
      ? [{
          playerId: row.playerId,
          playerName: row.playerName,
          birthdate: row.birthdate,
          isActive: row.isActive,
        }]
      : [],
  );
  const lastUpdated = rows.find((row) => row.kind === "metadata")?.lastUpdated ?? null;
  const response = NextResponse.json({ items, lastUpdated });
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
