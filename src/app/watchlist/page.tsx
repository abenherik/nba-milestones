"use client";

import { useEffect, useState } from "react";

type WatchlistItem = {
  playerId: string;
  playerName: string;
  birthdate: string | null;
  isActive: number;
};

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);

  useEffect(() => {
    fetch("/api/watchlist", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setItems(data.items ?? []));
  }, []);

  async function remove(playerId: string) {
    await fetch("/api/watchlist", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ playerId }),
    });
    setItems((current) => current.filter((item) => item.playerId !== playerId));
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-3xl font-bold">Watchlist</h1>
      <div className="mt-8 grid gap-3">
        {items.map((item) => (
          <article key={item.playerId} className="flex items-center justify-between rounded-2xl border p-4">
            <div>
              <p className="font-semibold">{item.playerName}</p>
              <p className="text-xs text-zinc-500">{item.isActive ? "Active" : "Inactive"}</p>
            </div>
            <button
              type="button"
              onClick={() => remove(item.playerId)}
              className="rounded-full border px-3 py-2 text-xs font-bold"
            >
              Remove
            </button>
          </article>
        ))}
      </div>
    </main>
  );
}
