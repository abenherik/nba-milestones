"use client";

import { useEffect, useState } from "react";

type Player = {
  id: string;
  full_name: string;
  is_active: boolean | number;
};

type WatchlistResponse = {
  items?: Array<{ playerId: string }>;
};

export default function Home() {
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState<Player[]>([]);
  const [selected, setSelected] = useState<Player[]>([]);
  const [watchlist, setWatchlist] = useState<Set<string>>(new Set());
  const [savingPlayer, setSavingPlayer] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/watchlist", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load your watchlist.");
        return response.json() as Promise<WatchlistResponse>;
      })
      .then((data) => setWatchlist(new Set(data.items?.map((item) => item.playerId) ?? [])))
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Could not load your watchlist.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const query = search.trim();
    if (!query) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/players?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Player search failed. Please try again.");
        const data = await response.json() as { players?: Player[] };
        setSuggestions(data.players ?? []);
      } catch (cause: unknown) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Player search failed.");
        setSuggestions([]);
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  function selectPlayer(player: Player) {
    setSelected((current) =>
      current.some((item) => item.id === player.id) ? current : [...current, player],
    );
    setSearch("");
    setSuggestions([]);
  }

  async function toggleWatch(playerId: string) {
    const method = watchlist.has(playerId) ? "DELETE" : "POST";
    setSavingPlayer(playerId);
    setError("");
    try {
      const response = await fetch("/api/watchlist", {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not update your watchlist.");
      }
      setWatchlist((current) => {
        const next = new Set(current);
        if (method === "POST") next.add(playerId);
        else next.delete(playerId);
        return next;
      });
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not update your watchlist.");
    } finally {
      setSavingPlayer(null);
    }
  }

  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-semibold">Select Players</h1>
      <label htmlFor="player-search" className="sr-only">Search players</label>
      <input
        id="player-search"
        type="search"
        placeholder="Search players..."
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          if (!event.target.value.trim()) setSuggestions([]);
        }}
        className="mb-2 w-full"
        autoComplete="off"
      />

      {error && (
        <p role="alert" className="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {suggestions.length > 0 && (
        <ul className="mb-4 rounded border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          {suggestions.map((player) => (
            <li
              key={player.id}
              className="cursor-pointer px-3 py-2 hover:bg-blue-50 dark:hover:bg-zinc-800"
            >
              <button
                type="button"
                onClick={() => selectPlayer(player)}
                className="w-full border-0 bg-transparent p-0 text-left hover:bg-transparent"
              >
                {player.full_name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 space-y-4">
        {selected.map((player) => {
          const isWatching = watchlist.has(player.id);
          return (
            <article key={player.id} className="rounded border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{player.full_name}</h2>
                  <p className="text-xs text-zinc-500">{player.is_active ? "Active" : "Inactive"}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleWatch(player.id)}
                  disabled={savingPlayer === player.id}
                  className={`rounded px-3 py-1 font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 ${
                    isWatching
                      ? "border-blue-700 bg-blue-600 text-white"
                      : "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100"
                  }`}
                >
                  {savingPlayer === player.id ? "Saving..." : isWatching ? "Watching" : "Add to Watchlist"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
