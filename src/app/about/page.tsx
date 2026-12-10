import { Card } from "@/components/Card";

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">How NBA Milestones calculates stats</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This page explains the calculations behind the leaderboards and why
          the results may differ from StatMuse or other sources.
        </p>
      </header>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-semibold">Before-age totals</h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          A player&apos;s age is calculated on each game&apos;s date using their
          birthdate. A before-age leaderboard adds the selected stat from games
          where the player was younger than the chosen age. The cutoff is strict:
          a game on a player&apos;s 25th birthday is not included in the
          &ldquo;before age 25&rdquo; total.
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Regular-season games are included by default. Turn on
          &ldquo;Include Playoffs&rdquo; to add postseason games.
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-semibold">Milestone-game counts</h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Each qualifying game counts once. Stat thresholds use at least the
          displayed amount (for example, 20+ points). A double-double means at
          least 10 in two of points, rebounds, assists, blocks, and steals; a
          triple-double means at least 10 in three. A 5x5 requires at least 5
          in all five stats.
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          The selected age cutoff and regular-season/playoff setting are applied
          to these games as well.
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-semibold">Why numbers can differ</h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Age filters are not always defined the same way. This app uses a
          player&apos;s age on each game date. Some sources assign one age to
          an entire season (for example, age on February 1), which can count
          games on different sides of a birthday differently. Playoff inclusion
          and the exact birthday cutoff can also vary.
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          This app sums player game-log records and does not apply
          season-level adjustments for most stats. For historical steals where
          NBA game logs omit per-game values, the app applies the difference
          from official season totals to the before-age steals leaderboard,
          but only when the player stayed the same age throughout that season.
          These season corrections affect total steals, not game-by-game
          milestone classifications. Historical game logs can otherwise be
          incomplete or differ from season-total feeds, so comparisons with
          StatMuse or another provider may not match exactly. Recent seasons
          are refreshed from NBA Stats.
        </p>
      </Card>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        For a fair comparison, check that both sources use the same stat, age
        definition, season type, and data update.
      </p>
    </article>
  );
}
