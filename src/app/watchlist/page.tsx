"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ageAt, getBirthdayCountdown } from "@/lib/age";
import type { WatchlistMilestoneStat } from "@/lib/milestones";

type Milestones = {
  currentAge: number | null;
  ages: number[];
  inHuntStats: WatchlistMilestoneStat[];
};

type WatchlistItem = {
  playerId: string;
  playerName: string;
  birthdate: string | null;
  isActive: boolean | number;
  milestones?: Milestones;
};

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState("");
  const [milestoneErrors, setMilestoneErrors] = useState<Record<string, string>>({});
  const [loadingPlayers, setLoadingPlayers] = useState<Record<string, boolean>>({});
  const [removingPlayer, setRemovingPlayer] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const requestedPlayers = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();
    async function loadWatchlist() {
      setLoadingList(true);
      setListError("");
      try {
        const response = await fetch("/api/watchlist", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not load your watchlist.");
        const data = await response.json() as {
          items?: WatchlistItem[];
          lastUpdated?: string | null;
        };
        setItems(data.items ?? []);
        setLastUpdated(data.lastUpdated ?? null);
      } catch (cause: unknown) {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setListError(cause instanceof Error ? cause.message : "Could not load your watchlist.");
      } finally {
        setLoadingList(false);
      }
    }

    void loadWatchlist();
    return () => controller.abort();
  }, []);

  const refreshMilestones = useCallback(async (playerId: string) => {
    setLoadingPlayers((current) => ({ ...current, [playerId]: true }));
    setMilestoneErrors((current) => ({ ...current, [playerId]: "" }));
    try {
      const response = await fetch(
        `/api/milestones?view=watchlist&playerId=${encodeURIComponent(playerId)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not load milestone progress.");
      }
      const milestones = await response.json() as Milestones;
      setItems((current) =>
        current.map((item) => item.playerId === playerId ? { ...item, milestones } : item),
      );
    } catch (cause: unknown) {
      setMilestoneErrors((current) => ({
        ...current,
        [playerId]: cause instanceof Error ? cause.message : "Could not load milestone progress.",
      }));
    } finally {
      setLoadingPlayers((current) => ({ ...current, [playerId]: false }));
    }
  }, []);

  useEffect(() => {
    if (loadingList) return;
    for (const item of items) {
      if (!item.milestones && !requestedPlayers.current.has(item.playerId)) {
        requestedPlayers.current.add(item.playerId);
        void refreshMilestones(item.playerId);
      }
    }
  }, [items, loadingList, refreshMilestones]);

  async function removePlayer(playerId: string) {
    setRemovingPlayer(playerId);
    setListError("");
    try {
      const response = await fetch("/api/watchlist", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(data?.error ?? "Could not remove this player.");
      }
      requestedPlayers.current.delete(playerId);
      setItems((current) => current.filter((item) => item.playerId !== playerId));
    } catch (cause: unknown) {
      setListError(cause instanceof Error ? cause.message : "Could not remove this player.");
    } finally {
      setRemovingPlayer(null);
    }
  }

  async function refreshAll() {
    setRefreshingAll(true);
    for (const item of items) {
      await refreshMilestones(item.playerId);
    }
    setRefreshingAll(false);
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className="space-y-4">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-400"
      >
        <span aria-hidden="true">←</span> Back to player search
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Your Watchlist</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Top-25 before-age leaderboards and milestone-game progress for each player.
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Last updated: {lastUpdated ? new Date(lastUpdated).toLocaleString() : "Not recorded"}
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={refreshingAll}
            className="rounded bg-zinc-200 px-3 py-1 text-sm hover:bg-zinc-300 disabled:cursor-wait disabled:opacity-60 dark:bg-zinc-700 dark:hover:bg-zinc-600"
          >
            {refreshingAll ? "Refreshing all..." : "Refresh all"}
          </button>
        )}
      </div>

      {listError && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {listError}
        </p>
      )}

      {loadingList && <p className="py-4 text-sm text-zinc-500">Loading watchlist...</p>}

      {!loadingList && items.length === 0 && !listError && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="font-medium">Your watchlist is empty.</p>
          <p className="mt-1 text-sm text-zinc-500">Search for a player and add them to follow their milestone progress.</p>
          <Link href="/" className="mt-4 inline-flex rounded bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700">
            Select players
          </Link>
        </div>
      )}

      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {items.map((item) => {
          const stats = item.milestones?.inHuntStats ?? [];
          const isCollapsed = collapsed[item.playerId] ?? false;
          const visibleStats = expanded[item.playerId] ? stats : stats.slice(0, 6);
          const age = ageAt(item.birthdate, today);
          const birthdayCountdown = getBirthdayCountdown(item.birthdate);
          const isActive = Boolean(item.isActive);
          return (
            <li key={item.playerId} className="py-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{item.playerName}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    {age !== null && <span>Age {age}</span>}
                    {birthdayCountdown && (
                      <span>
                        Turns {birthdayCountdown.nextAge}{" "}
                        {birthdayCountdown.daysUntil === 0
                          ? "today"
                          : `in ${birthdayCountdown.daysUntil} ${birthdayCountdown.daysUntil === 1 ? "day" : "days"}`}
                      </span>
                    )}
                    <span className={`rounded px-1.5 py-0.5 ${
                      isActive
                        ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
                        : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                    }`}>
                      {isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshMilestones(item.playerId)}
                    disabled={Boolean(loadingPlayers[item.playerId]) || refreshingAll}
                    className="rounded bg-zinc-200 px-2 py-1 text-xs hover:bg-zinc-300 disabled:cursor-wait disabled:opacity-60 dark:bg-zinc-700 dark:hover:bg-zinc-600"
                  >
                    {loadingPlayers[item.playerId] ? "Refreshing..." : "Refresh milestones"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void removePlayer(item.playerId)}
                    disabled={removingPlayer === item.playerId}
                    className="rounded border-blue-700 bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {removingPlayer === item.playerId ? "Removing..." : "Remove"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollapsed((current) => ({ ...current, [item.playerId]: !isCollapsed }))}
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} milestones for ${item.playerName}`}
                    aria-expanded={!isCollapsed}
                    className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    title={isCollapsed ? "Expand" : "Collapse"}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className={`h-4 w-4 text-zinc-600 transition-transform dark:text-zinc-300 ${isCollapsed ? "" : "rotate-180"}`}
                    >
                      <path fillRule="evenodd" d="M10 3a1 1 0 01.832.445l6 8a1 1 0 01-1.664 1.11L10 5.882 4.832 12.555A1 1 0 013.168 11.445l6-8A1 1 0 0110 3z" clipRule="evenodd" />
                    </svg>
                  </button>
                </div>
              </div>

              {milestoneErrors[item.playerId] && (
                <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 text-sm text-red-700 dark:text-red-300">
                  <span>{milestoneErrors[item.playerId]}</span>
                  <button
                    type="button"
                    onClick={() => void refreshMilestones(item.playerId)}
                    className="rounded border-red-300 px-2 py-1 text-xs dark:border-red-800"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!isCollapsed && stats.length > 0 && (
                <div className="mt-2">
                  <h3 className="mb-1 text-sm font-semibold">In the Hunt Milestones</h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleStats.map((stat) => (
                      <article key={`${stat.category}-${stat.metric}-${stat.age}`} className="flex min-h-24 flex-col justify-between rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-800">
                        <div className="font-medium">{stat.leaderboard}</div>
                        <div className="my-1">
                          Rank: <span className="font-bold">#{stat.rank}</span>
                          <span className="mx-1 text-zinc-400">·</span>
                          Value: <span className="font-bold tabular-nums">{stat.value.toLocaleString()}</span>
                        </div>
                        {stat.nextRank ? (
                          <p className="text-green-700 dark:text-green-400">
                            Needs <span className="font-bold">{stat.nextRank.needed.toLocaleString()}</span> more to reach #{stat.nextRank.rank} ({stat.nextRank.player})
                          </p>
                        ) : (
                          <p className="text-zinc-500">Currently #1 on this leaderboard.</p>
                        )}
                      </article>
                    ))}
                  </div>
                  {stats.length > 6 && (
                    <button
                      type="button"
                      className="mt-2 rounded bg-zinc-100 px-2 py-1 text-xs hover:bg-zinc-200 dark:bg-zinc-700 dark:hover:bg-zinc-600"
                      onClick={() => setExpanded((current) => ({ ...current, [item.playerId]: !current[item.playerId] }))}
                    >
                      {expanded[item.playerId] ? "Show less" : `Show all (${stats.length})`}
                    </button>
                  )}
                </div>
              )}

              {!isCollapsed && item.milestones && stats.length === 0 && !milestoneErrors[item.playerId] && (
                <p className="mt-2 text-sm italic text-zinc-500">No Top-25 milestones for this player yet.</p>
              )}
              {isCollapsed && item.milestones && (
                <p className="mt-2 text-xs italic text-zinc-500">
                  Milestones collapsed{stats.length ? ` (${stats.length})` : ""}.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
