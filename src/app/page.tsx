"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Player = {
  id: string;
  full_name: string;
  birthdate: string | null;
  is_active: number;
};

export default function Home() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      const response = await fetch(`/api/players?${params}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (response.ok) {
        const data = await response.json();
        setPlayers(data.players ?? []);
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function toggleWatch(playerId: string) {
    const response = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ playerId }),
    });
    if (response.ok) {
      router.push("/watchlist");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <nav className="mb-10 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-orange-500">
            NBA records
          </p>
          <h1 className="mt-2 text-3xl font-bold">NBA Milestones</h1>
        </div>
        <div className="flex gap-2">
          <a href="/watchlist" className="rounded-full border px-4 py-2 text-sm font-semibold">
            Watchlist
          </a>
          <a href="/leaderboards" className="rounded-full border px-4 py-2 text-sm font-semibold">
            Leaderboards
          </a>
        </div>
      </nav>

      <section className="rounded-3xl border border-white/10 bg-zinc-950 p-6 text-white shadow-xl">
        <label htmlFor="player-search" className="text-sm text-zinc-400">
          Search the player database
        </label>
        <input
          id="player-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search players..."
          className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-lg outline-none ring-orange-500 focus:ring-2"
        />
      </section>

      <section className="mt-6 grid gap-3 sm:grid-cols-2">
        {players.map((player) => (
          <article
            key={player.id}
            className="flex items-center justify-between rounded-2xl border bg-white p-4 shadow-sm dark:bg-zinc-900"
          >
            <div>
              <h2 className="font-semibold">{player.full_name}</h2>
              <p className="mt-1 text-xs text-zinc-500">
                {player.is_active ? "Active" : "Inactive"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleWatch(player.id)}
              className="rounded-full bg-orange-500 px-3 py-2 text-xs font-bold text-white"
            >
              Watch
            </button>
          </article>
        ))}
      </section>
    </main>
  );
}
