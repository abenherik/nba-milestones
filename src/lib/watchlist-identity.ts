import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const WATCHLIST_COOKIE = "nba_watchlist";
const localSecret = "local-development-only-watchlist-secret";

function secret(): string {
  const configured = process.env.WATCHLIST_SECRET;
  if (process.env.NODE_ENV === "production" && !configured) {
    throw new Error("WATCHLIST_SECRET must be configured in production.");
  }
  return configured ?? localSecret;
}

function sign(id: string): string {
  return createHmac("sha256", secret()).update(id).digest("hex");
}

export function resolveWatchlistIdentity(request: NextRequest): {
  userKey: string;
  token?: string;
} {
  const value = request.cookies.get(WATCHLIST_COOKIE)?.value;
  if (value) {
    const [id, signature] = value.split(".");
    if (id && signature && /^[0-9a-f]{64}$/.test(signature)) {
      const expected = sign(id);
      if (timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
        return { userKey: id };
      }
    }
  }

  const id = randomUUID();
  return { userKey: id, token: `${id}.${sign(id)}` };
}

export function setWatchlistIdentityCookie(
  response: NextResponse,
  token: string | undefined,
): void {
  if (!token) return;
  response.cookies.set(WATCHLIST_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
