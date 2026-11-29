import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { queryRows } from "@/lib/database";

const querySchema = z.object({ q: z.string().trim().max(100).optional() });

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  }

  const { q } = parsed.data;
  const rows = await (q
    ? queryRows(`
        SELECT id, full_name, birthdate, is_active
        FROM players
        WHERE lower(full_name) LIKE lower($1)
        ORDER BY full_name
        LIMIT 20
      `, [`%${q}%`])
    : queryRows(`
        SELECT id, full_name, birthdate, is_active
        FROM players
        ORDER BY full_name
        LIMIT 50
      `));
  return NextResponse.json({ players: rows });
}
